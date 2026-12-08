import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://xtnjamiqvazmxiymewfk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Q6rcYsl05LuU4bXDcSZEdg_5mB8nyGq';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
