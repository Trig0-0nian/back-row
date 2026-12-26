# Notes

The full method with formulas, proofs and live figures is inside the app under **Notes & Proofs** (`src/pages/Notes.tsx`). This file covers how the code is laid out, how each part can be explained, and what a school-wide version would still need.

## The idea in five steps

1. **Sound to a seat.** Walls act as mirrors. Every reflection that arrives within 50 ms helps, and is added up one by one. Later sound is a smooth decay.
2. **Seat to a score.** The speech transmission index (IEC 60268-16) says how much of the rise and fall of speech survives echo and noise, from 0 to 1.
3. **Score to words.** Published listening tests turn the index into words caught, by age. Second-language and hearing-loss tables from the standard shift the index first.
4. **Score to a plan.** Every combination of fixes is scored. For each price, the best one is kept.
5. **Model to reality.** A clap, two recordings or a class check correct the model for a real room.

## Where to look

| Question | File |
|---|---|
| Where do the reflections come from? | `src/engine/field.ts` |
| How long does the room ring? | `reverberation` in `src/engine/scene.ts` |
| How is the index worked out? | `src/engine/sti.ts` |
| How does the index become words? | `src/engine/listeners.ts` |
| Why does this word fade and not that one? | `src/engine/words.ts` |
| How are the fixes chosen? | `src/engine/plan.ts` |
| How are seats swapped? | `src/engine/assign.ts` |
| Who gets the blame, echo or noise? | `blame` in `src/engine/evaluate.ts` |
| How does a clap become a number? | `src/engine/decay.ts` |
| How is the sound made? | `src/engine/ir.ts`, `src/audio/player.ts` |
| How is a class check scored? | `src/engine/check.ts` |
| How do phones connect? | `src/live/transport.ts`, `src/live/protocol.ts` |
| How is one budget split over a school? | `src/engine/school.ts` |
| How are bad seats shared out? | `src/engine/rota.ts` |
| How does the live wall ignore the teacher's voice? | `Floor` in `src/engine/live.ts` |
| How is the 3D room built? | `src/three/Room3D.ts`, `src/three/textures.ts` |
| How do the rings in the plan and the 3D room move? | `src/ui/waves.ts` |
| How does the listening test hide the seats? | `makeTrials` in `src/pages/Test.tsx` |
| How does the ear glide and settle? | `src/ui/ear.ts` |

`src/engine` never touches the page. It runs the same in a worker, in a test and in a script.

## State

| Kind | Where | Lives |
|---|---|---|
| The room, undo history, saved rooms | `state/room.ts` | `localStorage`, checked on load |
| Results from the workers | `state/derive.ts` | Memory, keyed by the content of the room |
| A shared room | `state/codec.ts` | The part of the address after `#`, which browsers never send to a server |
| Panels, ear, playback, theme | `state/ui.ts` | Memory (theme is stored) |
| The rooms of a school | `state/school.ts` | `localStorage`, checked on load. Price curves stay in memory |
| A class check | `live/host.ts` | Memory of the teacher's browser |
| Names in the seating rota | `pages/Rota.tsx` | That page only, never stored |

Every boundary is parsed with Zod: saved rooms, links, opened files, worker requests and each network message.

A student's tap shows at once, then waits for the teacher's browser to confirm. If the answer is refused or nothing comes back in four seconds, the tap is taken back and the student is told.

## Assumptions worth knowing

| Assumption | Value | Where |
|---|---|---|
| Felt pads quiet the chairs by | 10 dB | `scene.ts` |
| A fan on low is quieter by | 8 dB | `scene.ts` |
| A sealed door blocks a further | 8 dB | `scene.ts` |
| A clip-on amplifier adds | 8 dB | `scene.ts` |
| An open window is open over | a tenth of its glass | `scene.ts` |
| A voice is quieter from behind by | 2 to 18 dB, low to high | `scene.ts` |
| The model's word counts as | 8 answers in a class check | `check.ts` |
| A teacher speaks | 130 words a minute | `pages/Year.tsx` |
| Extra noise on the live wall sounds like | voices | `live.ts` |

These are round numbers, not measurements. They are named constants or sit in one line each, so they are easy to change and see the effect.

## Repeating the outside check

```bash
node --experimental-strip-types scripts/export-reference-rooms.ts > ref.json
pip install pyroomacoustics scipy
python scripts/compare.py ref.json src/data/crosscheck.json
```

The notes page draws its figure from `src/data/crosscheck.json`, so a new run updates the page.

`npm run speech` rebuilds the word data after changing a recording in `public/speech`. `npm run thumbnail -- --png` redraws the thumbnail and link preview around `docs/model.webp`, a picture of the 3D room taken from the app.

## Drawing in 3D

`Room3D` is a plain class with no React in it. The page hands it a room, the seat results and the ear, and it draws only when something moves or the fans turn. It stops when it is scrolled out of sight, drops its resolution if frames run long, and gives its graphics memory back when closed. If WebGL is missing the plan takes over, and the plan can do everything the model can.

## What a school-wide version would need

The app is complete without a server. To keep rooms and checks for a whole school, or a district, add the following.

**Storage.** Postgres, one row per room and per check. The room document is already versioned (`v: 1`) and validated, so it can be stored as it is.

```sql
create table schools (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create table members (
  school_id uuid not null references schools on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('teacher', 'facilities', 'admin')),
  primary key (school_id, user_id)
);
create table rooms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete cascade,
  doc jsonb not null check ((doc->>'v')::int = 1),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  version int not null default 1
);
create table checks (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms on delete cascade,
  seed int not null,
  taken_at timestamptz not null default now(),
  seats jsonb not null -- seat number to { n, k }, never a name
);

create index rooms_by_school on rooms (school_id, updated_at desc);
create index checks_by_room on checks (room_id, taken_at desc);
create index members_by_user on members (user_id);
```

**Access rules.** Members read their own school. Teachers edit rooms and add checks. Nobody edits a finished check.

```sql
alter table rooms enable row level security;
alter table checks enable row level security;

create policy read_rooms on rooms for select using (
  exists (select 1 from members m where m.school_id = rooms.school_id and m.user_id = auth.uid()));
create policy edit_rooms on rooms for update using (
  exists (select 1 from members m where m.school_id = rooms.school_id and m.user_id = auth.uid()));
create policy add_checks on checks for insert with check (
  exists (select 1 from rooms r join members m using (school_id)
          where r.id = checks.room_id and m.user_id = auth.uid()));
create policy read_checks on checks for select using (
  exists (select 1 from rooms r join members m using (school_id)
          where r.id = checks.room_id and m.user_id = auth.uid()));
```

`auth.uid()` is Supabase's. Use your own session function elsewhere. Add matching policies for `schools`, `members` and room creation.

**Saving.** Send `version` with each save and update only where it matches. On a clash, keep both and let the person choose. The undo history already holds the earlier state to go back to.

**Live checks.** Run your own PeerJS server and a TURN relay. Some school networks block direct connections between devices, and a relay is the only way through. Limit how often a code can be tried.

**Privacy.** Keep it as it is now: seats, not names. A record of which seat scored badly on which day can point to a child, so delete raw checks after a set time and keep only the room's average.

## References

- IEC 60268-16. Objective rating of speech intelligibility by speech transmission index.
- Allen, J. B. and Berkley, D. A. (1979). Image method for efficiently simulating small-room acoustics. J. Acoust. Soc. Am. 65, 943.
- Arau-Puchades, H. (1988). An improved reverberation formula. Acustica 65, 163.
- Astolfi, A., Bottalico, P. and Barbato, G. (2012). Subjective and objective speech intelligibility investigations in primary school classrooms. J. Acoust. Soc. Am. 131, 247. https://doi.org/10.1121/1.3662060
- Bradley, J. S. and Sato, H. (2008). The intelligibility of speech in elementary school classrooms. J. Acoust. Soc. Am. 123, 2078. https://doi.org/10.1121/1.2839285
- Carvalho, A. P. O. and Vieira, S. C. P. (2015). Sound absorption of egg boxes and trays. Inter-Noise 2015.
- House, A. S. et al. (1965). Articulation-testing methods: consonantal differentiation with a closed-response set. J. Acoust. Soc. Am. 37, 158.
- Schroeder, M. R. (1965). New method of measuring reverberation time. J. Acoust. Soc. Am. 37, 409.
- Tardini, V., Fratoni, G. and D'Orazio, D. (2025). Survey of national target values on classroom acoustics.
- Vorländer, M. (2008). Auralization. Springer. Absorption tables as distributed with pyroomacoustics.
