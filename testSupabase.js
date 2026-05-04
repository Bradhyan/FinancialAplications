import { createClient } from '@supabase/supabase-js';

const supabaseUrl = "https://xxsssouaraidsmypguue.supabase.co";
const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh4c3Nzb3VhcmFpZHNteXBndXVlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc4NTQ0MDEsImV4cCI6MjA5MzQzMDQwMX0.L1XhBA5W24-WYStPXKNzxolq4klci-suSLk-bDeffCI";

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testFetch() {
  const { data, error } = await supabase.from('transactions').select('*').limit(1);
  console.log("Data:", data);
  console.log("Error:", error);
}

testFetch();
