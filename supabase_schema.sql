-- Habilitar extensión para generar IDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabla: transactions
CREATE TABLE transactions (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES auth.users NOT NULL,
  title TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  date TEXT NOT NULL,
  month TEXT NOT NULL,
  "creditId" TEXT,
  "fixedExpenseId" TEXT,
  "fixedIncomeId" TEXT,
  "installmentNumber" NUMERIC
);

-- 2. Tabla: credits
CREATE TABLE credits (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES auth.users NOT NULL,
  title TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  installments NUMERIC NOT NULL,
  "interestRate" NUMERIC NOT NULL,
  "interestType" TEXT NOT NULL,
  "startDate" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL
);

-- 3. Tabla: fixedExpenses
CREATE TABLE "fixedExpenses" (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES auth.users NOT NULL,
  name TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  "createdAt" TEXT NOT NULL
);

-- 4. Tabla: fixedIncomes
CREATE TABLE "fixedIncomes" (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES auth.users NOT NULL,
  name TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  "createdAt" TEXT NOT NULL
);

-- Activar RLS (Seguridad) en todas las tablas
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fixedExpenses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fixedIncomes" ENABLE ROW LEVEL SECURITY;

-- Políticas de seguridad: Solo el dueño de la fila puede leer/escribir
CREATE POLICY "Users can manage their own transactions" ON transactions FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Users can manage their own credits" ON credits FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Users can manage their own fixed expenses" ON "fixedExpenses" FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Users can manage their own fixed incomes" ON "fixedIncomes" FOR ALL USING (auth.uid() = user_id);

-- IMPORTANTE: Activar el Realtime para estas tablas para que la app se actualice al instante
alter publication supabase_realtime add table transactions;
alter publication supabase_realtime add table credits;
alter publication supabase_realtime add table "fixedExpenses";
alter publication supabase_realtime add table "fixedIncomes";
