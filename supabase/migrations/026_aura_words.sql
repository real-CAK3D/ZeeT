-- ZeeT words (docs/terminology.md): points are "aura", friends are the "gang", the monthly pool is "the pot".
-- Rewrites only the user-facing messages inside existing functions; grants are kept.
do $$
declare f record; def text; nd text; pairs text[][] := array[
  ['''Not enough points''', '''Not enough aura'''],
  ['''You need % more points''', '''You need % more aura'''],
  ['''The lowest price is 100 points''', '''The lowest price is 100 aura'''],
  ['''Put in at least 1 point''', '''Throw in at least 1 aura'''],
  ['''You only have % points''', '''You only have % aura'''],
  [''' points are yours''', ''' aura is yours'''],
  ['''🏆 You won the monthly pool!''', '''Big W! You won the pot!'''],
  ['''You can only add friends''', '''You can only add people from your gang'''],
  ['''You can only gift friends or people in your rooms''', '''You can only gift your gang or people in your rooms''']];
  i int;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'zt\_%' and p.prokind = 'f' loop
    def := pg_get_functiondef(f.oid);
    nd := def;
    for i in 1 .. array_length(pairs, 1) loop
      nd := replace(nd, pairs[i][1], pairs[i][2]);
    end loop;
    if nd <> def then execute nd; end if;
  end loop;
end $$;
