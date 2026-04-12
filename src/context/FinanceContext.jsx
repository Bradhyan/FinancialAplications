import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { db } from '../firebase';
import { 
  collection, 
  addDoc, 
  deleteDoc, 
  doc, 
  query, 
  where, 
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import { generateAmortizationSchedule } from '../utils/amortization';

// 1. Creación del Contexto: Aquí es donde almacenamos globalmente la información financiera
const FinanceContext = createContext();

// Hook personalizado para acceder fácilmente a toda la lógica desde cualquier componente
export const useFinance = () => useContext(FinanceContext);

export const FinanceProvider = ({ children }) => {
  const { currentUser } = useAuth(); // Extraemos al usuario logueado
  
  // -- ESTADOS GLOBALES --
  const [transactions, setTransactions] = useState([]); // Base de datos local de movimientos
  const [credits, setCredits] = useState([]); // Base de datos local de préstamos
  const [loading, setLoading] = useState(true); // Pantalla de carga
  
  // Este estado define el mes exacto que estamos analizando ('AAAA-MM')
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().substring(0, 7));

  // --- EFECTO 1: SINCRONIZACIÓN CON FIREBASE ---
  // Este bloque de código vigila en tiempo real los cambios en tu base en la nube
  useEffect(() => {
    // Si no hay nadie logueado, vaciamos todo por seguridad
    if (!currentUser) {
      setTransactions([]);
      setCredits([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    
    // Consultamos únicamente los datos donde userId sea igual a tu ID 
    const txQuery = query(collection(db, 'transactions'), where('userId', '==', currentUser.id));
    const creditQuery = query(collection(db, 'credits'), where('userId', '==', currentUser.id));

    let loadedTxs = false;
    let loadedCredits = false;
    
    const checkLoading = () => {
      if (loadedTxs && loadedCredits) setLoading(false);
    };

    // onSnapshot es la magia de Firebase: Actualiza tu app al instante si algo cambia en el servidor
    const unsubscribeTxs = onSnapshot(txQuery, (snapshot) => {
      const txs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      // Ordenamos para que las transacciones más recientes queden de primeras
      txs.sort((a, b) => new Date(b.date) - new Date(a.date));
      setTransactions(txs);
      loadedTxs = true;
      checkLoading();
    }, (error) => {
      console.error("Error fetching transactions: ", error);
      loadedTxs = true;
      checkLoading();
    });

    const unsubscribeCredits = onSnapshot(creditQuery, (snapshot) => {
      const crs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setCredits(crs);
      loadedCredits = true;
      checkLoading();
    }, (error) => {
      console.error("Error fetching credits: ", error);
      loadedCredits = true;
      checkLoading();
    });

    // Función de limpieza: apagamos la "vigilancia" cuando cerramos sesión
    return () => {
      unsubscribeTxs();
      unsubscribeCredits();
    };
  }, [currentUser]);

  // --- EFECTO 2: INYECCIÓN AUTOMÁTICA DE CUOTAS DE CRÉDITO ---
  // Por cada crédito que tengas activo, calculamos si este mes ya se venció una cuota para cobrártela
  useEffect(() => {
    if (loading || !currentUser || credits.length === 0) return;

    const syncInstallments = async () => {
      const now = new Date();
      let hasMissing = false;
      const missingInstallments = [];

      credits.forEach(credit => {
        // Obtenemos todo el plan matemático de amortización 
        const schedule = generateAmortizationSchedule(credit);
        
        schedule.forEach(inst => {
          const instDate = new Date(inst.paymentDate);
          
          // Si la fecha de pago de esta cuota es HOY o YA PASÓ...
          if (instDate <= now) {
            // Verificamos si en nuestra base ya existe registrada
            const exists = transactions.some(tx => tx.creditId === credit.id && tx.installmentNumber === inst.installmentNumber);
            
            // ¡Si no existe, la preparamos para descontarla como Gasto!
            if (!exists) {
              missingInstallments.push({
                creditId: credit.id,
                installmentNumber: inst.installmentNumber,
                title: `Cuota ${inst.installmentNumber}/${credit.installments}: ${credit.title || 'Crédito'}`,
                amount: inst.installmentAmount.toFixed(2), // Usamos toFixed solo para la BD
                type: 'expense',
                category: 'Credit Payment',
                date: inst.paymentDate,
                userId: currentUser.id
              });
              hasMissing = true;
            }
          }
        });
      });

      // Insertamos todas las cuotas faltantes en lote (Batch) directo a Firebase
      if (hasMissing) {
        try {
          const batch = writeBatch(db);
          missingInstallments.forEach(inst => {
            const newDocRef = doc(collection(db, 'transactions'));
            batch.set(newDocRef, inst);
          });
          await batch.commit();
        } catch (e) {
          console.error("Error syncing credit installments automatically: ", e);
        }
      }
    };

    syncInstallments();
  }, [credits, transactions, loading, currentUser]);

  // --- MÉTODOS CRUD INTERACTIVOS ---

  // Método general para guardar una nueva transacción en la Nube
  const addTransaction = async (transaction) => {
    if (!currentUser) return;
    try {
      await addDoc(collection(db, 'transactions'), {
        userId: currentUser.id,
        // Si no nos pasan fecha puntual, por defecto es hoy
        date: new Date().toISOString(),
        ...transaction
      });
    } catch (e) {
      console.error("Error adding document: ", e);
    }
  };

  // Método general para registrar un préstamo
  const addCredit = async (credit) => {
    if (!currentUser) return;
    try {
      await addDoc(collection(db, 'credits'), {
        userId: currentUser.id,
        createdAt: new Date().toISOString(),
        ...credit
      });
    } catch (e) {
      console.error("Error adding credit: ", e);
    }
  };

  const deleteTransaction = async (id) => {
    try {
      await deleteDoc(doc(db, 'transactions', id));
    } catch (e) {
      console.error("Error deleting document: ", e);
    }
  };

  const deleteCredit = async (id) => {
    try {
      await deleteDoc(doc(db, 'credits', id));
    } catch (e) {
      console.error("Error deleting credit: ", e);
    }
  };

  // --- FUNCIONES DE FILTRO ---
  // Utilizamos useMemo para memorizar esta lista y evitar recalcular alocadamente
  // Filtra todo dejándonos solo las fechas que coincidan con 'AAAA-MM'
  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => t.date.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  // Genera el sumario financiero (Total Ingresos vs Egresos del Mes)
  const getSummary = () => {
    return filteredTransactions.reduce((acc, curr) => {
      const amount = parseFloat(curr.amount);
      if (curr.type === 'income') {
        acc.income += amount;
        acc.balance += amount; // Suma a tu dinero disponible
      } else {
        acc.expense += amount;
        acc.balance -= amount; // Resta a tu dinero disponible
      }
      return acc;
    }, { balance: 0, income: 0, expense: 0 });
  };

  // Exportamos toda la caja de herramientas estructurada al resto de React
  return (
    <FinanceContext.Provider value={{
      transactions,
      filteredTransactions,
      credits,
      selectedMonth,             // <-- Controla el Viaje en el Tiempo (MES)
      setSelectedMonth,
      addTransaction,
      addCredit,
      deleteTransaction,
      deleteCredit,
      getSummary,                // <-- Generador de la caja de Balance
      loading
    }}>
      {children}
    </FinanceContext.Provider>
  );
};
