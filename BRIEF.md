# Brief: write brand-new "In this town..." stories

These scripts drive an automated pipeline: Blender 3D render of blocky Roblox-style characters + a cloned narrator voice -> 50-60 second vertical videos. The user approved story #1 "Sneeze Money" (first object in stories1.js) — read it as the MODEL for tone, structure and shot density. NEVER edit it.

The user now wants EVERYTHING changed in each of the other stories: a brand-new premise, new title, new hero, new hero name, new supporting cast, new town name, new town look. Nothing should be carried over from the old story in that slot (old titles listed below — do not reuse those premises), and nothing should copy these reference premises: name-says-dollar, everyone speaks a different language, guardian angels, doorman with red/grey doors.

Old premises to AVOID: Sneeze Money, The Shadow Quit, Grandma Parkour, Pigeon Police, Duck Accountant, Toaster Teacher, Fish Mayor, Frog Lawyer, Toast Ghost, Baby CEO, Robot Vacuum Mayor, Shrinking Gym, Rooster Union, Rocket Pizza, Moon Closed, One Book Library, Dog Bus Driver, Goat Bank, Cactus Advice, Sandwich Dad, Pigeon Staring Contest, Grandpa DJ, Broccoli Truck, Sheep Barber, Backwards Car, Penguin Ice Cream, Scared Firefighter, Late Clock Tower, Bear Bakery, Statue Roommate, Hamster Battery, Alien Substitute, Jello Pool, Vending Dad, Cat Judge, Frog Weather, Superhero Grandpa, Snail Chase, Lemonade Empire, Hydrant Chief, Runaway Rock, Cow Abduction, Homework Cow, Balloon Traffic Light, Egg Bank, Rocket Neighbor, The Giant Door, Free Wishes, Talking Fridge, Mood Height.

## Story requirements
- 180-205 words of narration (sum of each line's first string), 16-19 lines, ~28-36 shots.
- First-person kid narrator (the hero). Open: "In this town, <one weird rule>." Then "Here is the catch." + the downside of the rule, 1-2 quick examples of townspeople living with it, then "My name is <NAME>, and ..." with the hero's specific problem.
- Escalation with concrete funny numbers/details, 1-2 plans/attempts that backfire, a real surprising twist near the end, and a punchy callback last line.
- Strong, clear, visual premise (something the 3D scenes can SHOW). Kid-friendly, absurd, funny, a bit of heart. No real brands/people/logos.
- Short spoken sentences (read by TTS). Numbers as words. No emojis. Avoid contractions/apostrophes inside the single-quoted JS strings ("I am", "do not"), or escape as \'.
- Each story must be different from the others in your file (different rule, different locations emphasized, different landmark, palette, sky, trees).

## Object schema (look at existing objects in the files for exact syntax)
```
{
  title: 'Short Title', voice: 'clone',
  town: { name: 'TOWN NAME', trees: T, ground: G, sky: S, mount: 0|1, land: L, pal: P },
  cast: { H: { k: 'boy'|'girl'|'kid', n: 'HERONAME', skin: 'a'..'e', hair: HAIR, hc: '#hex', top: TOP, tc: '#hex', pc: '#hex', acc: ACC, ac: '#hex' },
          other: { k: KIND, ...same optional fields } , pet: { k: 'dog', c: '#hex' } },
  lines: [ ['Narration.', 'shot', 'shot'], ... ],
},
```
- trees: palm pine round willow dead cactus | ground: grass snow sand autumn | sky: day sunset night
- land (town landmark): fountain clocktower windmill statue bigtree school lighthouse courthouse castle tower cityhall barn rocketpad observatory library bonetower bankdome watertower bakery club farmsilo bridge igloo firestation waterslide mall volcano giantdoor well
- pal: pastel warm cool bright earth beach green dark city farm clean neon desert
- hair: pony slick bob afro spiky buns bald long mohawk cap messy braids curly fade bowl pigtails puffs
- top: hoodie tee jacket sweater vest dress suit tank overalls space fire raincoat cop lab
- acc: beanie glasses bow headband headphones shades (optional) ; skin a=light b=yellow c=brown d=tan e=dark
- Supporting cast may be any KIND below (humans: boy girl kid man woman mom dad grandma grandpa baby mayor cop doctor chef baker teacher principal judge agent buff mailman worker; others: robot alien ghost genie + animals/objects). Give named cast humans a distinct look with fields above. Animals take `c: '#hex'`.

## Shot DSL (space-separated tokens; every shot MUST include exactly one cam and one @loc)
- cam: close | med | full | wide | low | aerial  (vary: close-ups for reactions, aerial/wide for establishing shots)
- @loc: bakery bank beach bedroom court farm firestation gym hospital house jail kitchen landmark library mall mansion office park party plaza pool school shop space stage street
- actors `who:act:face` (who = cast key, H = hero, or a generic kind, or `crowd` / `crowd:act:face`). Max 3 actors (crowd counts as one). First actor = camera subject.
  kinds: agent alien baby baker bear boy buff cactus cat chef chicken cop cow dad doctor dog duck fishbowl flower fridge frog genie ghost giraffe girl goat grandma grandpa hamster hydrant judge kid lamp mailman man mayor mom mouse penguin pigeon pony principal robot rock shadow sheep snail squirrel statue teacher toaster vacuum vending woman worker
  acts: bow cheer climb cry dance drive eat fall fix flex flip float fly give hold hug idle knock land laugh leap lift march point pop pose run salute scare shake shrug sit slam sleep sneeze spin spray stare talk type walk wave wink zoom
  faces: angry cool deadpan happy sad scared shock sick sleepy smug stare worried
- `hold=X` immediately after an actor with act `hold` (X: apple bag balloon book box bread broccoli burger cake camera card carrot chips coin crown cup egg fishbowl fly gift icecream ladder letter microwave milk pancakes phone pizza rock salad sandwich scissors soup spider ticket tie vac wrench)
- after an actor: `scale=N` (e.g. 3 for giant, 0.4 for tiny), `hat=cowboy`, `hat=shades`, `hair=wool`
- fx: +coins +money +hearts +sparkle +stars +confetti +tears +fire +rain +snow +splash +flash +shake +q +! +zzz
- `prop=X` (X: balloon bars blender book bread burger bus cake camera candle car cash chain clocktower cone corn couch cup desk egg flower freezer fridge globe icecream icetruck jello ladder laptop leaf letter map mic moon moonface pan pebble pizza podium police rocket shoe sign soup spider stand table trafficlight tree trophy turntable tv ufo vault well wheel)
- `sign=SHORT_TEXT` (big sign board) and `pop=TEXT` (floating popup, e.g. pop=+$1, pop=WOW), underscores = spaces
- time: night | sunset | day
Use ONLY these tokens. Visuals must match what is said; use plenty of reactions/fx so it feels exciting.

## Validate
`cd /home/user/huss/s2 && node validate.mjs N` must end with OK. Then `node dump.mjs` (prints 50).
