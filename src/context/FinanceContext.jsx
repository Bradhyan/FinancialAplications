import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { supabase } from '../supabaseClient';
import { generateAmortizationSchedule } from '../utils/amortization';

const FinanceContext = createContext();

export const useFinance = () => useContext(FinanceContext);

export const FinanceProvider = ({ children }) => {
  const { currentUser } = useAuth();
  
  const [transactions, setTransactions] = useState([]);
  const [credits, setCredits] = useState([]);
  const [fixedExpenses, setFixedExpenses] = useState([]);
  const [fixedIncomes, setFixedIncomes] = useState([]);
  const [loading, setLoading] = useState(true);
  
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().substring(0, 7));

  // Funciones para recargar datos
  const fetchTransactions = useCallback(async () => {
    if (!currentUser) return;
    const { data } = await supabase.from('transactions').select('*').eq('user_id', currentUser.id).order('date', { ascending: false });
    if (data) setTransactions(data);
  }, [currentUser]);

  const fetchCredits = useCallback(async () => {
    if (!currentUser) return;
    const { data } = await supabase.from('credits').select('*').eq('user_id', currentUser.id);
    if (data) setCredits(data);
  }, [currentUser]);

  const fetchFixedExpenses = useCallback(async () => {
    if (!currentUser) return;
    const { data } = await supabase.from('fixedExpenses').select('*').eq('user_id', currentUser.id);
    if (data) setFixedExpenses(data);
  }, [currentUser]);

  const fetchFixedIncomes = useCallback(async () => {
    if (!currentUser) return;
    const { data } = await supabase.from('fixedIncomes').select('*').eq('user_id', currentUser.id);
    if (data) setFixedIncomes(data);
  }, [currentUser]);

  // Sincronización inicial y Realtime
  useEffect(() => {
    if (!currentUser) {
      setTransactions([]);
      setCredits([]);
      setFixedExpenses([]);
      setFixedIncomes([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    const loadAll = async () => {
      await Promise.all([
        fetchTransactions(),
        fetchCredits(),
        fetchFixedExpenses(),
        fetchFixedIncomes()
      ]);
      setLoading(false);
    };

    loadAll();

    // Configurar Supabase Realtime
    const channel = supabase.channel('public-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${currentUser.id}` }, () => {
        fetchTransactions();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'credits', filter: `user_id=eq.${currentUser.id}` }, () => {
        fetchCredits();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fixedExpenses', filter: `user_id=eq.${currentUser.id}` }, () => {
        fetchFixedExpenses();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fixedIncomes', filter: `user_id=eq.${currentUser.id}` }, () => {
        fetchFixedIncomes();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser, fetchTransactions, fetchCredits, fetchFixedExpenses, fetchFixedIncomes]);

  // Inyección de Créditos
  useEffect(() => {
    if (loading || !currentUser || credits.length === 0) return;

    const syncInstallments = async () => {
      const now = new Date();
      let missingInstallments = [];

      credits.forEach(credit => {
        const schedule = generateAmortizationSchedule(credit);
        
        schedule.forEach(inst => {
          const currentMonthString = now.toISOString().substring(0, 7);
          const instMonthString = inst.paymentDate.substring(0, 7);
          
          if (instMonthString <= currentMonthString) {
            const exists = transactions.some(tx => tx.creditId === credit.id && tx.installmentNumber === inst.installmentNumber);
            
            if (!exists) {
              missingInstallments.push({
                creditId: credit.id,
                installmentNumber: inst.installmentNumber,
                title: `Cuota ${inst.installmentNumber}/${credit.installments}: ${credit.title || 'Crédito'}`,
                amount: Number(inst.installmentAmount.toFixed(2)),
                type: 'expense',
                category: 'Credit Payment',
                date: inst.paymentDate,
                month: inst.paymentDate.substring(0, 7),
                user_id: currentUser.id
              });
            }
          }
        });
      });

      if (missingInstallments.length > 0) {
        try {
          const { error } = await supabase.from('transactions').insert(missingInstallments);
          if (error) console.error("Supabase Error syncing credit installments: ", error);
        } catch (e) {
          console.error("Error syncing credit installments automatically: ", e);
        }
      }
    };

    syncInstallments();
  }, [credits, transactions, loading, currentUser]);

  // Inyección de Gastos Fijos
  useEffect(() => {
    if (loading || !currentUser || fixedExpenses.length === 0) return;

    const syncFixedExpenses = async () => {
      const currentMonth = new Date().toISOString().substring(0, 7);
      let missingExpenses = [];

      fixedExpenses.forEach(fe => {
        const exists = transactions.some(tx => tx.fixedExpenseId === fe.id && tx.month === currentMonth);
        
        if (!exists) {
           missingExpenses.push({
               user_id: currentUser.id,
               fixedExpenseId: fe.id,
               month: currentMonth,
               title: fe.name,
               amount: Number(fe.amount),
               type: 'expense',
               category: fe.name,
               date: new Date().toISOString()
           });
        }
      });

      if (missingExpenses.length > 0) {
        try {
          const { error } = await supabase.from('transactions').insert(missingExpenses);
          if (error) console.error("Supabase Error syncing fixed expenses: ", error);
        } catch (e) {
          console.error("Error syncing fixed expenses automatically: ", e);
        }
      }
    };

    syncFixedExpenses();
  }, [fixedExpenses, transactions, loading, currentUser]);

  // Inyección de Ingresos Fijos
  useEffect(() => {
    if (loading || !currentUser || fixedIncomes.length === 0) return;

    const syncFixedIncomes = async () => {
      const currentMonth = new Date().toISOString().substring(0, 7);
      let missingIncomes = [];

      fixedIncomes.forEach(fi => {
        const exists = transactions.some(tx => tx.fixedIncomeId === fi.id && tx.month === currentMonth);
        
        if (!exists) {
           missingIncomes.push({
               user_id: currentUser.id,
               fixedIncomeId: fi.id,
               month: currentMonth,
               title: fi.name,
               amount: Number(fi.amount),
               type: 'income',
               category: 'Fixed Income',
               date: new Date().toISOString()
           });
        }
      });

      if (missingIncomes.length > 0) {
        try {
          const { error } = await supabase.from('transactions').insert(missingIncomes);
          if (error) console.error("Supabase Error syncing fixed incomes: ", error);
        } catch (e) {
          console.error("Error syncing fixed incomes automatically: ", e);
        }
      }
    };

    syncFixedIncomes();
  }, [fixedIncomes, transactions, loading, currentUser]);

  // CRUD
  const addTransaction = async (transaction) => {
    if (!currentUser) return;
    try {
      const txDate = transaction.date || new Date().toISOString();
      const txMonth = txDate.substring(0, 7);
      
      const { error } = await supabase.from('transactions').insert([{
        user_id: currentUser.id,
        date: txDate,
        month: txMonth,
        ...transaction
      }]);
      
      if (error) {
        console.error("Supabase Error adding transaction: ", error);
      }
    } catch (e) {
      console.error("Error adding document: ", e);
    }
  };

  const addCredit = async (credit) => {
    if (!currentUser) return;
    try {
      await supabase.from('credits').insert([{
        user_id: currentUser.id,
        createdAt: new Date().toISOString(),
        ...credit
      }]);
    } catch (e) {
      console.error("Error adding credit: ", e);
    }
  };

  const addFixedExpense = async (fixedExpense) => {
    if (!currentUser) return;
    try {
      await supabase.from('fixedExpenses').insert([{
        user_id: currentUser.id,
        createdAt: new Date().toISOString(),
        ...fixedExpense
      }]);
    } catch (e) {
      console.error("Error adding fixed expense: ", e);
    }
  };

  const updateFixedExpense = async (id, updatedData) => {
    if (!currentUser) return;
    try {
      await supabase.from('fixedExpenses').update(updatedData).eq('id', id);
      
      const currentMonth = new Date().toISOString().substring(0, 7);
      const injectedTx = transactions.find(tx => tx.fixedExpenseId === id && tx.month === currentMonth);
      if (injectedTx) {
        await supabase.from('transactions').update({
          title: updatedData.name,
          amount: updatedData.amount,
          category: updatedData.name
        }).eq('id', injectedTx.id);
      }
    } catch (e) {
      console.error("Error updating fixed expense: ", e);
    }
  };

  const deleteTransaction = async (id) => {
    try {
      await supabase.from('transactions').delete().eq('id', id);
    } catch (e) {
      console.error("Error deleting document: ", e);
    }
  };

  const deleteCredit = async (id) => {
    try {
      await supabase.from('credits').delete().eq('id', id);
    } catch (e) {
      console.error("Error deleting credit: ", e);
    }
  };

  const deleteFixedExpense = async (id) => {
    try {
      await supabase.from('fixedExpenses').delete().eq('id', id);
    } catch (e) {
      console.error("Error deleting fixed expense: ", e);
    }
  };

  const addFixedIncome = async (fixedIncome) => {
    if (!currentUser) return;
    try {
      await supabase.from('fixedIncomes').insert([{
        user_id: currentUser.id,
        createdAt: new Date().toISOString(),
        ...fixedIncome
      }]);
    } catch (e) {
      console.error("Error adding fixed income: ", e);
    }
  };

  const updateFixedIncome = async (id, updatedData) => {
    if (!currentUser) return;
    try {
      await supabase.from('fixedIncomes').update(updatedData).eq('id', id);
      const currentMonth = new Date().toISOString().substring(0, 7);
      const injectedTx = transactions.find(tx => tx.fixedIncomeId === id && tx.month === currentMonth);
      if (injectedTx) {
        await supabase.from('transactions').update({
          title: updatedData.name,
          amount: updatedData.amount
        }).eq('id', injectedTx.id);
      }
    } catch (e) {
      console.error("Error updating fixed income: ", e);
    }
  };

  const deleteFixedIncome = async (id) => {
    try {
      await supabase.from('fixedIncomes').delete().eq('id', id);
    } catch (e) {
      console.error("Error deleting fixed income: ", e);
    }
  };

  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => t.date && t.date.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  const getSummary = () => {
    return filteredTransactions.reduce((acc, curr) => {
      const amount = parseFloat(curr.amount);
      if (curr.type === 'income') {
        acc.income += amount;
        acc.balance += amount;
      } else {
        acc.expense += amount;
        acc.balance -= amount;
      }
      return acc;
    }, { balance: 0, income: 0, expense: 0 });
  };

  return (
    <FinanceContext.Provider value={{
      transactions,
      filteredTransactions,
      credits,
      fixedExpenses,
      fixedIncomes,
      selectedMonth,
      setSelectedMonth,
      addTransaction,
      addCredit,
      addFixedExpense,
      updateFixedExpense,
      deleteFixedExpense,
      addFixedIncome,
      updateFixedIncome,
      deleteFixedIncome,
      deleteTransaction,
      deleteCredit,
      getSummary,
      loading
    }}>
      {children}
    </FinanceContext.Provider>
  );
};
