-- Weitere Statistikwerte pro Spiel (game_history), gezählt aus den Aufnahme-Summen.
-- Ältere Spiele behalten NULL, so sieht die Statistik, ab wann es die Werte gibt.
--
--   scores_60         Aufnahmen mit 60–99 Punkten
--   scores_100        Aufnahmen mit 100–139 Punkten
--   scores_140        Aufnahmen mit 140–179 Punkten (180er stehen weiter in one_eighties)
--   first9_avg        Schnitt der ersten drei Aufnahmen jedes Legs
--   best_leg_visits   wenigste Aufnahmen in einem gewonnenen Leg (NULL = kein Leg gewonnen)
--   checkout_chances  Aufnahmen, die auf einem mit drei Darts checkbaren Rest begonnen haben
--                     (Checkout-Quote = legs_won / checkout_chances)
--
-- Rückgängig machen:
--   alter table public.game_history
--     drop column if exists scores_60, drop column if exists scores_100, drop column if exists scores_140,
--     drop column if exists first9_avg, drop column if exists best_leg_visits, drop column if exists checkout_chances;

alter table public.game_history
    add column if not exists scores_60        smallint,
    add column if not exists scores_100       smallint,
    add column if not exists scores_140       smallint,
    add column if not exists first9_avg       numeric(6,2),
    add column if not exists best_leg_visits  smallint,
    add column if not exists checkout_chances smallint;
