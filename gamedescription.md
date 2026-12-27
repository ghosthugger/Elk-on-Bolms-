# Elk on Bolmsö: game description

This is a summary of what the game should be, based on the owner's instructions in the chat where the game was built and on the intent of Erik's pull requests (#1–#3). It is meant to be enough to build a new game that is not identical, but quite similar.

It deliberately leaves out choices made during implementation (engines, numbers, file layouts and so on), unless the owner explicitly chose them.

---

## 1. Core idea

- You are an **elk** running around a 3D world that is a real place.
- **Start:** Bollstad Hjärtstorp 2, Bolmsö, in Lake Bolmen, Småland, Sweden.
  - Pin at about 56.95284 N, 13.71612 E.
  - Google Maps links: https://maps.app.goo.gl/WDjfQkYYszyhBqYp6 and https://maps.app.goo.gl/ronKQDRBkgB8bC518
- It is a **3D game that runs in the browser**, and it **must run on a phone**. Running well on a phone matters more than fancy graphics. (This was later relaxed; see section 4.)
- **Real-world detail:** include as much detail from the real place as possible. Use OpenStreetMap, Google Maps or whatever sources can be found, and later Lantmäteriet (section 3).

## 2. The world

### Size and scale
- The world covers **all of Bolmsö, at real 1:1 scale**. The owner chose 1:1 when asked about scale.

### Real places that must be where they are in reality
- **The church** in the north-west, close to the **ferry**.
- **The bridge** on the east side. On the other side of the bridge is **the village shop**.
- **Bakarebo** in the south.

### Roads
- Roads follow the real roads.
- They must be **continuous**, with no gaps or roads that just stop. For example, the road from Hjärtstorp to the main road must connect.
- **No trees on roads.**

### Buildings
- Real buildings around Bollstad and the start.
- **All the buildings on the island** come from Lantmäteriet's own building outlines (about 1,700 of them): their real positions, sizes, shapes and orientations, and whether each is a house or an outbuilding. A house with an extension (an L or T shape) is built as a main body with wings. They replaced the earlier tracing from Min karta. Two different buildings never stand inside each other: an outline that wraps round a house (a carport or a porch) is left out, and no road runs through a building.
- **Heights and roofs** come from Lantmäteriet's laser scanning (Laserdata skog): each building's wall height, roof height and which way the ridge runs, measured for about 1,650 of the buildings. Tall houses get a row of windows on each floor. Where trees hide a roof, the usual roof is kept.
- The family's houses at Bollstad Hjärtstorp keep their colours and look (constitution rule 3), including their heights and roofs; they only moved to their exact real positions. Things placed next to a house (the family's spots, props, villagers) moved with it.
- **Jetties:** the jetties and piers from Lantmäteriet's map are in the game and can be walked on. The piers in the bay by the start house are placed by hand instead, see the next section.

### The road from Hjärtstorp/Haga to the main road
- **From the intersection to the main road** where the tractors pass, trees and other details should **match Google Street View as closely as possible**.
- **What Street View shows (2024):**
  - The road is **narrow asphalt**.
  - At the intersection there is a **stone wall along the field** on the left, with big birches.
  - Then comes **dense birch and other broad-leaved woods close to the road**, with bracken along the verges.
  - Then a stretch with a **spruce plantation on the right**.
  - Then a **farmyard** with big broad-leaved trees.
  - Finally **open pastures with a wire fence** and solitary trees, up to the main road.

### The bay by the start house (Hjärtstorpsviken)
Placed after an aerial view and a sketch map the owner corrected (`assets/lm/traced/hjartsvik_bay.json`).
- **The shoreline** follows the owner's line, and the water is shallow close to the shore.
- **Stone piers:** the piers in the bay are built of big stones. The one in the middle ends in a concrete platform, and some of the others have wooden decks. The elk can walk on all of them. Small boats lie moored beside them.
- **The public beach:** a small road goes down behind the small red shed to the stone pier and a little beach. It is the only public beach here. **Villagers sometimes come there to swim**: they walk down the road, swim a round, stand on the beach and go home again. They don't mind a calm elk.
- **Trees between the house and the beach:** dense trees, mostly spruce, grow from behind the small red shed down to the shore. The public beach can't be seen from the start house, and the house can't be seen from the beach.
- **Other beaches:** there are more small sandy beaches along the bay.
- **Flat rock (häll):** the grey areas by the water below the start house, and at the south side of the bay, are flat stone.
- **Stones under the surface:** besides the rocks that stick up (see Lake and shore) there are many stones that almost reach the surface. They are hard to see, and **a boat runs onto them**.
- **By the start house:** a hedge towards the road (the elk can jump it), and **one flagpole** with the Swedish flag, between the house and the hedge and close to the hedge. A small red shed stands by the road.
- **Dense spruce** grows north of the road, east of the start house.

### Hjärtsvik, Hjärtstorp and Haga
- The houses and outbuildings around Hjärtsvik, Hjärtstorp and Haga follow a Lantmäteriet map the owner supplied (Min karta).
- **House 2 and house 10 on that map, and the buildings around them, are Falu red.** House 2 is the start house. It has a **red tile roof**.
- **Hjärtstorp 11**, by the lake south of Hjärtsvik, and the two outbuildings at the end of its drive are missing from Lantmäteriet's data, so they are placed by hand from an aerial view (`assets/lm/traced/missing_buildings.json`). The house has a wing towards the lake and a red tile roof. All three are red and one storey high (the owner, 2026-12-26); their exact heights are estimates.
- **The old stone wall.** It runs along the road through Hjärtstorp, on the north-east side of the road. It is shown as a blue line on the owner's map, from the bend above Hjärtstorp down towards the junction.
  - It was built about 200 years ago and has grown into a beautiful wall.
  - It is made of rounded stones about 2–5 dm across.
  - It stands about 1 m from the side of the road and follows the road.
  - Flowers and grass grow beside it, and sometimes on top of it.
- **Broad-leaved woods.** The areas the owner circled on the map should be mainly birch and other broad-leaved trees:
  - north of the road loop at Hjärtsvik, by the forest track (but the spruce east of the start house is dense spruce);
  - inside the road bend west of Hjärtstorp.

### Urban, the barn and the tractor
- **The barn by house 10:** approach the **northern double doors** with Urban’s keys to open them and see the grey tractor inside. Walk through the doorway and approach the tractor to climb aboard. Drive out through the open doors, not through the walls. Trees, parked cars and the farmers' tractors and wagons stop the tractor too. If the shared tractor is elsewhere, the map shows its position and a message at the door says whether it is parked or being driven. Restarting a run does not reset the shared tractor.
- **The tractor** is an old grey Ferguson TE20 in its real size, and looks as good as the family's cars: rounded bonnet with a barred grille, headlamps, lugged rear tyres, curved mudguards, an engine you can see and a lifting linkage at the back. Its wheels roll and the front wheels steer. When an elk drives, the steering wheel is pulled out so that its front hooves reach it.
- **Urban fetches the tractor:** if the tractor stands outside the barn for **an hour** without anyone driving it, Urban goes and picks it up and drives it home to the barn. If your elk is close by, you see him climb on and drive off towards Hjärtstorp, and he won't let you take it from him on the way. Farther away, the tractor is simply back in the barn. Online, the shared island keeps the hour, so the tractor goes home for everyone at once. The hour is real time, not game time: offline it keeps passing while the game is paused or in the background, and online it passes on the server even when nobody is playing.
- **The keys:** to open the door you need the keys. **Urban**, an NPC, has them.
- **Urban:** he hangs around **house 2 and house 10** and **sometimes bikes between them**.

### The family
The people living around the start, as the owner described them. Their exact activities can be improvised from this.

**Family tree**
- **Urban and Lisa** are the parents of **Åsa** and **Gösta**.
- **Åsa** is married to **Oskar**; their sons are **Vidar** and **Jonathan**.
- **Gösta** is the father of **Elin, Alva and Erik**. He is not married to, but lives with, **Yvonne**.
- **The grandchildren are not small kids:** Vidar, Jonathan, Elin, Alva and Erik are almost grown up, around **18 to 22**, and should be adult-sized.

**Where they live**
- **Åsa, Oskar, Vidar and Jonathan** live in the **upper house**: the one further from the lake, up by the barn (house 10). They hang out there.
- **Urban and Lisa** live in the **big house down by the lake** (house 2) and hang out there. They don't do much, except that Urban sometimes bikes up and down.
- **House 2 (the start house) has a terrace** on the lake side, attached to the house, with a **door into the house** and **stairs going up to it from the lake side**. Its railing and table are solid: the elk uses the stairs, or jumps out over the railing. The same goes for the porches of all houses, and for the pumps and tables at Qstar: the elk stops before its legs or head go through them, and if it turns into them it glides aside without jumping. It does not fit under the terrace floor, nor under the Tannåker bridges. Where the ground falls away in front of a porch, stone steps lead from the ground up to the door.

**What they do**
- **Biking and messy bikes:** people bike up and down between the houses a lot. They leave the bikes carelessly on the ground in front of the houses, so it's a bit of a mess.
- **Oskar** takes his **mountain bike** around the terrain.
- **Åsa** **runs** **all the way up to Perstorp in the north** and back. She runs fast (the owner asked for her running speed to be raised by 50%).
- **Vidar and Jonathan:**
  - fight with **tree swords**;
  - drive around with their **toy tractor**;
  - shoot at a **shooting range with a soft-air gun**.
- **Gösta** hangs around the houses. Sometimes he **takes the boat out** for a while and then comes back.
- **Gösta fetches the boat:** if the wooden boat is left somewhere other than tied up at its pole for **an hour** without anyone in it, Gösta goes and gets it and takes it back to the pole. If your elk is close by, you see him sit down at the motor and steer it home, and he won't let you climb in on the way. Farther away, the boat is simply moored at its pole again. Online, the shared island keeps the hour, so the boat goes home for everyone at once. The hour is real time, not game time: offline it keeps passing while the game is paused or in the background, and online it passes on the server even when nobody is playing.
- **Yvonne** **swims around the small island** outside (the actual island, not the rocks). Sometimes **Gösta swims with her**.
- **Elin, Alva and Erik** mostly hang out with Vidar and Jonathan and do various things:
  - sometimes they **go fishing**;
  - sometimes they **play in the woods** or **bike around**.

**Clothes and speech**
- **Lisa** wears a **red shirt**; **Urban** wears a **green shirt**.
- **Lisa** cares most about her **pelargoner** (geraniums), not so much about roses.
- The family speak **Swedish**. Their lines should sound natural and idiomatic, the way Swedes actually talk, not like sentences literally translated from English.

### The family's cars
- **The access road:** a short access road, about 30 m, runs near house 2, from the road loop up to the forest track going north through Hjärtsvik.
- **Three cars park there**, in the spots the owner marked:
  - a **red Ford Kuga**, owned by Åsa and Oskar;
  - an **ocean-race blue Volvo XC90 from 2006**, owned by Gösta;
  - a **black Kia EV6**, owned by Urban and Lisa.
- **They look like the real cars:** right size and shape, rounded bodies, shiny paint and glass that mirror the sky, the forest and the sun, proper lamps and grilles, and **aluminium wheels with spokes** that turn when the car drives. In Christmas mode they wear **studded winter tyres** and a dusting of snow.
- **No other cars** should be around these houses: the only parked cars near house 2 and house 10 are the family's three.
- **Driving away:** sometimes, not that often, the owners get into their cars, drive away and later come back.
- **Food shopping:** sometimes **Urban** drives away in the Kia to **buy food at ICA To Go in Tannåker**, and then drives back home.
- **Surf trips:** sometimes they first stop at **house 10**, pick up a **surfboard**, put it on the roof and drive off to **surf in Halmstad** for a few hours.
- **All cars can be rammed by the elk, including the family's cars by the first house.** Parked cars are solid: neither the elk nor Urban's tractor goes through them. Family cars stop for an elk that stands in the road, and farmers drive round Urban's tractor when it is left there.

### Lake and shore
- Bollstad's shoreline and the small island off the start should look like the satellite view.
- **Four rocks** stick clearly up out of the water in the lake just off the start, as the owner marked on a satellite image:
  - Two further out are small, roundish rocks, at about 56.95377 N, 13.71370 E and 56.95340 N, 13.71312 E.
  - Two closer to the shore are **longer than they are wide**: one at about 56.95306 N, 13.71448 E (running roughly north-north-west), and one at about 56.95311 N, 13.71520 E (running east–west).
- **Inland ponds** stay as ponds at their own level, but **shallow**, not as deep as the lake.

### Realism
- The world should look like reality. When map data is available, follow it very closely.

### Minigame: the Coronet race in the Stockholm archipelago
- In the **small bay north of Hjärtsvik** lies a **Coronet 32 Oceanfarer**, tied up to a **mooring buoy**.
- **Its looks:** it should look good and realistic, matching the owner's boat (CAD model in Fusion, plus a photo):
  - white hull with a dark sheer stripe;
  - pale sage-green deck and cabin top, cream cabin sides with long aluminium-framed windows and white curtains;
  - flybridge with windscreen and canvas, aluminium radar arch with a white dome;
  - stainless rails and bow pulpit, blue-capped fenders, a bow ladder;
  - the name "Cheri".
  - The pattern on the hull in the photo is reflections from the water, not paint.
- **Gösta** sometimes mentions the Coronet 32 lying north of Ängaberget.
- **Boarding:** swim out to it or take the other (rowing) boat to it. Climbing aboard asks if you want to race; say yes and you are **teleported to the Stockholm archipelago**.
- **Driving:** you drive the Coronet around using the **twin engine throttles** and the **steering wheel**.
- **Leaning in turns:** the boat leans **into** the turn, as a real planing boat does, not outwards.
- **The traffic separation scheme (trafiksepareringssystem):** out on the open fjärd the course now has to cross the shipping lanes where the **Viking Line ferries** go. A **giant Viking Glory** (and her sister) sails through and can be a bit in the way, so you have to navigate around it. Islands are moved where needed to make room for the lanes.
- **In winter (Christmas) mode the ferry is dressed up as Santa Claus** (its belt sits below the lettering on the hull); otherwise it looks like a normal Viking Line ferry.
- **The race:** a **race track that goes around some islands**, which you are supposed to finish.
- **More action:** the race shouldn't feel empty.
  - **Engines:** both are **diesels that top out at 3,900 rpm**, giving a **top speed of 34 knots**. They **roar** (not too loud), the sound varies with rpm, and a **turbo whir is clearly heard above about 3,000 rpm**.
- **Harder in the middle:** in the middle part of the race (out on the open fjärd) the **chop is bigger and the wind is stronger**, to make it more challenging (later turned up another notch). The start and finish are calmer.
  - **Water:** some **chop** on the water (more chop was asked for), and **wind** that sways the boat.
  - **Obstacles:** something friendly in the water to avoid, nothing violent: e.g. **ducks** (families of ducks) you have to steer around.
- **Lots of other boats** (the owner asked to double them, twice) are out on the water, and their crews **say nice things to you when you pass by**.

### Minigame: mountain biking with Oskar in Värnamo
- **Åsa** sometimes tells the elk to ask Oskar about Värnamo, and Oskar invites it himself.
- **Oskar** loves mountain biking in **Värnamo**, about an hour's drive away. When the elk passes Oskar, he asks if it wants to come along to Värnamo and bike. You answer **Ja or Nej** on a card like the other minigames' start cards (buttons, or 1 / Enter for Ja and 2 / Esc for Nej).
- **Yes:** Oskar says "meet me by the barn". He rides to the **red Ford**, puts his **fat bike on the rack at the back** and drives up to the **barn at Hjärtstorp** (by house 10). If the elk is there he stops, also just short of an elk that waits in the road up to 45 m from there. Meanwhile a **red dot** marks the place on the map, over the other markers by the barn. When he stops, the elk **jumps in** (jump next to the car). If the elk doesn't come, he gives up after a while and drives home. After the trip the elk stands on the verge beside the Ford, and he drives home.
- **The drive:** a short transition (about 10 seconds, can be skipped) seen first from the roadside and then **from the back seat**, with the elk sitting next to Oskar as he drives towards Värnamo past fields and red houses.
- **Real place:** the tracks are based on **Borgen Outdoor** in Alandsryd, Värnamo (marked trails, the very technical black SM track, a pump track, Borgenstugan and the Alandsrydsbacken ski slope).
- **Two tracks, chosen from a menu:**
  - **Svarta SM-banan:** an adventurous, technical **single track in the woods** (spruce, pine and birch, roots, logs, rock gardens, a boardwalk over a bog, banked berms). The elk **runs** it while Oskar rides his fat bike. You steer and brake; braking before sharp corners matters. **Pressing jump in a jump makes the elk do a backflip**, which gives a speed boost if it lands; landing upside down is a crash.
  - **Pumptracken:** an asphalt pump track with rollers and berms. The elk rides a **big skateboard with fat-bike wheels** and gains speed only by **pumping**: pushing down on the downslopes after each roller and in the berms, and letting up on the upslopes. A meter shows when to push. Three full laps after crossing the starting line.
- **The competition:** beat Oskar. It should be **really hard**: on the single track you need clean lines and backflips, and on the pump track your pumping must be almost perfectly timed. Best times are saved.
- Afterwards Oskar drives the elk back to Bolmsö.

### Minigame: Skip-Bo in house 10
- **House 10** is **Åsa and Oskar's house**, the upper house at **Hjärtstorp**. The place is called Hjärtstorp, never "Gärdstorp". In the game the house is called "Åsas och Oskars hus" (on the map, in messages and in what people say), never "house 10".
- If you **enter Åsa and Oskar's house**, you get to play **Skip-Bo** with **Alva and Jonathan**.
- You go in by **walking up the porch steps to the front door**, facing it. Running past the house, even close to its walls, never takes you inside.
- Play a card by selecting it and then a pile. Discarding one hand card ends your turn immediately, then Alva and Jonathan take their turns.

### Minigame: Ladcasinot in the barn at Hjärtstorp
- The entrance is on the barn's **long side facing the road**, a quarter of the way in from the right as you see it from the road, with a lantern beside the door. Urban's tractor entrance is on the northern gable. The casino waits while Oskar is picking you up.
- **A wall across the middle of the barn** separates the tractor's half from the casino. Neither the tractor nor the elk can get from one to the other inside the barn.
- **The sign:** when the casino is open, a big lit **CASINO** sign hangs over the door. It opens for four minutes now and then, and always when the elk goes in (and stays open for three minutes afterwards). It never turns the elk away.
- **It is a local event:** while it is open, villagers walk over from the road and go in, and some drop in while the elk is playing.
- **Inside is an old stable**, seen through the elk's eyes. There are horse boxes to the left and right of the aisle, now full of lawn mowers, rakes, spades and other tools. Drag to look around, and tap things or use the buttons to walk up to them.
- **The music** is casino music from a phone somebody left on a hay bale. Tap the phone to switch it off or on.
- The elk starts each run with **500 Treebux**. The balance stays with the elk between visits during the run. At zero, take 100 Treebux for free from the house bowl. Leaving a round forfeits the stake.
- **Roulette** is played on an **old bicycle wheel** mounted so that it spins. **Red and green zip ties** on the rim show the colours, with the numbers on bits of tape. A zip tie that sticks up through the spokes decides where the ball falls. The wheel has one zero, the **valve**. Even-money bets return twice the stake, a single number returns 36 times the stake, and zero wins only on a direct bet.
- **Pilkastning** gives the elk three darts. Tap the board or time the moving sight with Enter or Space. A total of 60, 90 or 120 points returns 1.5, 2.5 or 4 times the stake, rounded down.
- **Texas hold’em** is played on **the door of one of the horse boxes**. The dealer stands inside the box and the players stand outside. It pits the elk against Bonde-Berra and Kort-Kerstin. Everyone starts with the same stack and antes 10 TB or their remaining balance. Check or call, raise, go all-in or fold. The best five of seven cards win, with tied winners sharing the pot.
- Playing never attracts the police. **Råna casinot!** is a timed sequence: ram the safe with the antlers, bellow and scoop up the money, then kick the door open and flee. Success earns 600–900 TB. Missing or abandoning a raid after the first ram brings the police too. The safe takes 45 seconds outside to refill.

### Christmas mode
- A Christmas mode where the elk looks like an illuminated Christmas light sculpture of an elk (from the owner's photo): a cage of gold-painted wire, solid gold antler palms, and covered in warm-white lights. It is a winter night with snow on the ground, also round Oskar's pump track, and with moonlight on Bolmen outside the window of the bird room.

## 3. Map data sources

- **Lantmäteriet** (the Swedish mapping agency): the owner applied for, and got, access through Geotorget. The login is kept as GitHub repository secrets. It is never pasted in chat.
  - Available through the GitHub job: elevation model, land cover (Marktäcke), place names (Ortnamn) and the laser point cloud (Laserdata Nedladdning, skog).
  - Buildings and jetties: the owner downloaded the open vector data for Ljungby kommun from Geotorget; `tools/import_topografi.py` turns it into `assets/lm/island/byggnader.json`.
  - Not available: the surface model from aerial photos (it has a fee), aerial photos and other products. Re-check access when asked.
- **Lantmäteriet's "Min karta" app** can be zoomed in much further than the satellite screenshot. A Min karta screenshot of Bollstad was used for detail. That screenshot is not committed to the public repo; only data derived from it is.
- **OpenStreetMap** for roads, tracks, bridges, the ferry route and points of interest.
- **Owner-supplied Google Maps screenshots**, for reference only.

## 4. Look and feel

- **"More like GTA 6 than Minecraft":** realistic graphics, as realistic as possible while still rendering in a browser.
- **The elk and the people** should look realistic too, not blocky: search the internet for better (free, properly licensed) models.
- **Free assets** (textures and similar) are fetched by a GitHub Actions script. The owner asked for this script.
- A **graphics setting** that phones can turn down.
- **Ultra graphics** for computers with a graphics card, chosen on the start screen. It is a low evening sun with long shadows, a lake that mirrors the shore, the boats and the sky, mist with sunbeams, trees with real leaves and needles, and thick grass that the elk wades through. It is the same game: every tree stands where it stands in the other graphics. It draws less by itself when the computer can't keep up, and goes back to Realistic if even that is too much. Phones are not offered it and don't get slower because of it. The minigames look the same as in Realistic.
- **Language:** all text in the game is in **Swedish**: messages, menus, buttons, the HUD, the minigames and everything people say.

### Minigame: picking kantareller at Haganäs
- In the forest at **Haganäs / Haganäs udde** there is a minigame where the objective is to **pick mushrooms (kantareller)**.
- **Lisa, Åsa and the elk** pick in the same area at the same time.
- There are **plenty of kantareller**, but as everyone picks frenetically they **eventually run out**.
- **The winner is the one who picked the most, measured in volume**, so bigger kantareller are better.
- The kantareller **grow in clusters**. It is **fast to pick in the centre of a cluster**, but **slower once the easy ones in the middle are taken**.
- The kantareller **vary in size**; the ones in a cluster are **typically of similar size**.
- While picking, **M opens the big map** (as everywhere else on the island) to show where the clusters left are and where Lisa and Åsa are. **Esc closes the map first**; Esc with the map closed leaves the minigame.
- **The world stands still behind the result card** until you choose to pick again or go back.
- **Lisa and Åsa never walk through the elk or pick right under it.** They step round it, leave the kantareller the elk is standing over or picking to the elk, and keep from standing inside each other.

### Minigame: bird watching with Urban
- If you go onto the **terrace** of the start house and **walk through its door**, you come into a **room filled with cameras, binoculars and bird-watching tubes (spotting scopes)**.
- You can **bring them out on the terrace** and play a minigame where you **compete against Urban in identifying birds through the binoculars**.
- The birds should **look realistically like the real species** (real photographs are fine).
- **Urban's fågelrum is an actual 3D room**: you can't walk, but you can **drag to look around and zoom**, you **see the different pieces of equipment** and can **tap one to choose it** (and tap other things too). It should look **cool and realistic**, and the **camera gear should look very shiny**.

### People feel alive
- People who are standing around should not look stiff: they get small idle animations, like shifting their weight, looking around, waving at the elk and stepping back when it comes too close.

### The intro film
While the game is loaded but not started, the start screen can show a film of about two minutes: a drone flies over the island and past its attractions.
- **What it shows:** in over the lake to Hjärtstorp and through the terrace door into the bird room, out over the shore, into the barn past Urban's tractor, through the casino door into Ladcasinot, then the road through the forest, the kantareller at Haganäs, the Coronet, the stones, a hay wagon, Tannåker, the church and the ferry, and last the elk itself. Doors swing open and light spills out. The camera only goes in and out through open doors, and keeps clear of trees and roofs: the hay wagon is filmed from the road in front of it, and is one that meets no other tractor just then. In Christmas mode the same flight goes over the snowy night.
- **How it looks:** on computers with a graphics card the island is drawn in Ultra graphics, also when the game is set to Realistic, with the film's own photographed sky mirrored in the lake. If the computer can't keep up, the rest of the film is Realistic. The bird room and Ladcasinot look as in Realistic. On phones, and in Classic, the film looks like the game.
- **How it sounds:** happy, upbeat music written for the film, "Ut på äventyr": picked guitar, hand claps and a melody that lifts, as long as the film itself. It fades out when the film ends or is left, and is silent when the sound is off or the browser doesn't allow sound yet.
- **When it starts:** by itself when nobody has touched the start screen for 10 seconds, once per visit, **only on Wi-Fi or on a computer**, and never once a run has started. Never by itself on mobile data, with data saving on, for players who ask for less motion, or on phones that don't tell the game which connection they use (iPhones and Firefox).
- **Watching it on purpose:** **Visa introfilmen** on the start screen works on every device. It says how much it downloads when the connection is unknown, and on mobile data it plays without the extra download.
- **Leaving it:** any key, a tap, or **Till startskärmen** goes back to the start screen, and **Spela** starts the game. A paused run is left exactly as it was.
- **More detail than the game:** the film has photographed skies and photo-scanned objects (about 9 MB in all). They are separate files on the game's own site, downloaded one at a time while the film is already playing and freed from memory when it ends, so the game itself stays small and fast. If they can't be fetched, or graphics is set to Classic, the film plays with the game's own graphics.

### Tannåker (mainland, over the Bolmsö bridges)
- Tannåker is on the mainland. Where the road from the Bolmsö bridges ends at a T-junction there is a **Qstar gas station and an ICA To Go** shop, modelled after the owner's photos. They stand **along the road from Bolmsö (the stem of the T)**, on the **right-hand side when coming from Bolmsö**, facing that road, just before the junction. The tables, parasols, lamp posts and flagpoles stand on the grass, also where it slopes.

### The ferry to the mainland
- You can **take the ferry (Bolmsöleden) to the mainland in the northwest** (Sunnaryd), and back again. On the pier a green light and a hint show that the ferry is in. While it is out the light is red and the hint says to wait. The ship's cabin and sides are solid. An elk that swims goes round the ship, the piers and the jetties, not through or under them. The ship pushes Titanic aside if she lies in the way.
- The road leads **down a ramp onto the pier** on both sides, so the elk walks aboard without wading or jumping. The boom at the end of the pier stands open.

### Leaving the island
- The elk **can leave Bolmsö** in two ways: **over the bridges** in the east (to Tannåker) and **with the ferry** in the north-west (to Sunnaryd).
- On the mainland the elk can go **as far as the map reaches**.
- Swimming off the island is still not a way out: deep-water currents push the elk back towards the shore.

### Traffic rules
- **People go round the houses**, never through them, and nobody stands inside a wall.
- **Everyone keeps right.** Tractors, cars, bikes, pedestrians and elks all keep to the right when they meet another road user, so nobody passes through anyone else.

## 5. Moving around

### Controls
- **Phone:** touch controls. Buttons, map and prompts never cover each other: on a phone held sideways the four buttons stand in a row under the map.
- **Desktop:** keyboard and mouse.
- **Steam Deck and other gamepads:** the whole game can be played with only the gamepad. The left stick runs in the direction it points and the right stick looks around; A jumps, X rams, B bellows and R2 gallops. A light push on the stick walks. In menus, on start cards and in the card games a yellow frame moves between the buttons, A presses and B goes back. In the middle of a round B does nothing, so nobody leaves by mistake; the Menu button leaves. The game changes to the gamepad at its first input and back when the keyboard, mouse or screen is used, and a line at the bottom shows what the buttons do. A page (`deck/`) puts the game in the Deck's Steam library with one pasted line. The game still runs in any browser without installing anything.
- **Choice screens in minigames:** on desktop the mouse is locked for looking around, so every button on a minigame choice screen has a number badge, and the number keys pick it. Enter activates the focused choice-screen button, or the first available choice if no such button has focus. These screens no longer bring up the pause menu when they let go of the cursor. The badges are hidden on phones, where you tap. Answers use numbers, never letters such as Y/N, so they work the same in Swedish.
- **Back to the start screen:** the pause menu (Esc, or ❚❚ on a phone) has a **Till startskärmen** button. The start screen opens without reloading and the run stays paused behind it, so you can switch graphics and then press **Fortsätt spela**. Esc goes back to the pause menu, **Börja ny runda** restarts at once, and the elk's name can't be changed until the page is reloaded.
- **Christmas mode** is switched on the start screen or in the pause menu. There is no key for it during play.

### Minigames work the same way
All minigames (the Coronet race, mountain biking with Oskar, Skip-Bo, Ladcasinot, kantarell picking and bird watching) are entered and left in the same way:
- **Entering:** you walk (or swim, or row) up to the place where it starts: the Coronet's buoy, Oskar, the door of Åsa and Oskar's house, the casino door on the barn's road side, the mushroom basket at Haganäs, or the terrace door. A **start card** asks first, so you never fall into a minigame by accident. **1 / Enter** says yes and **2 / Esc** says "Inte nu". (Skip-Bo's card picks the game length, and the bird room's card picks the gear.) After "Inte nu", or after leaving, you have to walk away a few steps before you are asked again, and the hint to go in is hidden until then.
- **Leaving:** **Esc**, or the **"⟵ Tillbaka till Bolmsö"** button on screen (for phones), always leaves the minigame straight away and puts the elk back where it came in.
- **End screens:** the first button plays again (worded to fit the game, such as "Spela igen" or "Kör igen"), and the last button is always **"Tillbaka till Bolmsö"**.

### Gaits
These came from options the owner was offered for getting around faster without ruining the sense of distance; the owner chose these two:
- **A steady trot that never tires**, for covering long distances.
- **A gallop that uses a visible stamina bar**, refilled by trotting, walking or resting, and by eating apples.

### Tractors
- **Farmers drive tractors with hay wagons** between the church, the bridge and the shop, and down to Bakarebo in the south, giving faster transport.
- **About 10 tractors.**
- **The elk can jump onto the wagon** and ride along. Getting on must be **easy**: jump near a wagon, or walk up to one that has stopped. Running past a stopped wagon doesn't pull the elk aboard, and the wagon is solid: the elk goes round it. An elk in the way of a wagon that starts is pushed aside, not along the road. On the Tannåker bridges tractor and wagon drive on the roadway. At both ends of the route the farmer turns round in a loop beyond the road while he waits.
- Once aboard the elk **stays on the wagon until it jumps off**. After that it can stand beside the wagon without being pulled back; to ride again it jumps, or walks up to the wagon after having been away.
- Players need help **finding a ride**.

### The boat
- On the shore right below the house where the game starts, a **small wooden boat** is moored. The boat is called **Titanic**: the name is painted on a board on each side of the bow, and the game's messages, the to-do list and the map use it. It looks like the owner's photo:
  - light, varnished yellow wood;
  - room for 2–3 people;
  - two oars;
  - a small electric motor at the back.
- When not in use it is **tied to a pole standing in the water**, between the shore and the innermost of the lake rocks.
- **The elk can get into the boat** and either **row** it or **drive it with the electric motor**, and go anywhere on the water. Land, stones, jetties and the Coronet stop it, and it glides past its mooring pole.
- It has **no real function in the game**. It is just for fun.

### The Ryds 460
- The white boat moored in front of the start house (at a small orange buoy) is a **Ryds 460**: an open cream-white plastic boat, 4.55 x 1.75 m. It looks like the owner's photos: a clinker-built hull with a dark bottom, a broad blunt bow, a thick black rubber strake, a wide gunwale, a blue stripe with **RYDS 460** by the stern and a cut in the transom for the motor. Inside it has **two benches and a place to sit in the bow**. It carries two oars and a red petrol tank. On the stern sits a black **15 hp Mercury** steered with a tiller.
- **The elk can take it** anywhere on the lake. Getting in and out works as with Titanic, and the same things stop it: land, stones, jetties and other boats.
- **Row out first:** close to the shore it is too shallow for the motor, which is then tilted up. The elk rows until it is **about 50 metres from land**. A message says when it is deep enough, and pulling the rope too early tells how far is left.
- **The starting rope:** the ram button (click / F, **Starta** on a phone, X on a gamepad) pulls the rope. The elk turns round and yanks it with its mouth. A cold motor starts on the **third pull**, a warm one on the first.
- **20 knots:** with the motor running the boat does 20 knots. It lifts its bow, planes, leans into the turns and leaves a wake.
- Closer than 25 metres to land the motor stops and is tilted up again, and the elk rows the last bit.
- Left near its buoy it ties up again. Left somewhere else for **an hour**, Gösta has taken it home the next time the elk is away from it.
- Online, everyone sees who drives it, and nobody can climb into it while it is being driven. It takes no passengers.

## 6. Map (radar)

- A minimap in the corner. It can be **enlarged**.
- Because the world is large, the big map must be **zoomable** (and pannable) so you can see where the apples are.

### Att göra på Bolmsö

Open **Att göra** on the HUD or in Pause, or press **G**. Closed without a choice, it leads back to the pause menu if it was opened there. The guide lists six minigames, five rides, eating 25 apples and shaking off the police at a skeppssättning. It shows distance, compass direction, progress, tips from the family and who is there online. Family members sometimes suggest an unfinished activity. The button glows until you open the guide. Near a door, boat, ferry landing or mushroom basket, a short hint explains what to do.

**Följ** tracks one destination. **Visa på kartan** also centres the big map there. Tap a landmark or its name for details and choose **Visa väg** to follow it. Tap empty map space to close the map. A ring marks the destination and an arrow points towards it when it is off the minimap. Tap the destination chip to cancel. Reaching a fixed destination or completing its activity clears the route.

The checklist records rides on boarding, a successful escape at a skeppssättning, a visit to Ladcasinot and the other minigames at their existing completion milestones. Casino wins are announced separately. The saved run keeps completed activities. The last apple ends the run as before.

## 7. Scores

- A **high score table, shown at the start** of the game.
- Scores are **shared between players and sessions**. Storage options were discussed and the owner chose **Supabase**; the security risks were reviewed and the owner judged the setup "secure enough".
- **A run counts even if you only eat a few apples:** you can stop and save a partial run to get onto the scoreboard.
- If the shared leaderboard does not confirm your score, the game tells you whether it made this device's top ten, fell outside the top ten, or could not be stored on the device. Choose **Försök igen** to retry without adding a duplicate local entry.

## 7b. Multiplayer

- Everyone who plays at the same time is on **one shared island**. You see the other players' elks walking, trotting, galloping, swimming and riding the tractor, with each **player's name floating above their elk**.
- You type your elk's name on the start screen. The score card suggests the same name for the high score table. You can type another one there, and your saved round stays with the elk's own name. The server trims it to 16 characters and replaces rude names with "Älg", because names must stay kind (constitution rule 8).
- Multiplayer is **on whenever the server can be reached**. If it can't, the start screen shows nothing about it and the game is single player as before.
- Online, the **Bolmsöleden ferry** and the ten hay wagons follow a common timetable. A farmer can still wait for a nearby elk, then gradually catch up. The wooden boat, Urban's barn door and the grey tractor are shared. One elk drives each vehicle. Walk or swim up to an occupied boat to ride in the bow, and jump to get out. When the driver leaves, a passenger can take the helm without getting out.
- **Apples, scores, police and wolves stay separate.** A smashed mailbox, fence or other loose prop falls over for everyone. Only the elk that smashed it can receive loot, police attention or chaos points. The relay remembers up to 256 recent breaks for five minutes for players joining later.
- Tap the online count or press **P** to see names, activities and distances, mute a player or centre the big map on an elk. White map dots have names and travel details on the big map. Nearby elks gently move apart. Bellows, rams, jumps, splashes and Fika Turbo have visible effects. Chat announces apple milestones, unlocking the barn and minigame achievements with fixed Swedish messages.
- An elk in a separate minigame scene (Coronet, cycling, Skip-Bo, Ladcasinot or the bird room) disappears from the island until it returns. Elks picking mushrooms or watching birds on the terrace stay visible.
- **Text chat:** only shown when connected to the multiplayer server (hidden in single player or if the server cannot be reached). Players can open chat with **T / Enter** on desktop or the **Chatt** button on phone and send messages up to 140 characters. Messages are filtered by the server to keep the island kind (constitution rule 8), rendered as plain text, and players can locally mute individual players (silencing both their chat and voice).
- **Continue where you were.** The game saves locally even offline, every five seconds during play and when you make progress, pause or leave. The pause menu shows the save status and has a **Spara nu** button. Starting resumes a saved run automatically. Choose **Börja ny runda** on the start screen to discard a local run. Finishing, being caught, losing to a wolf or restarting clears the run.
- A save keeps your last safe spot on foot, heading, health, stamina, elapsed time, eaten apples, Urban's keys, barn door and completed activities. Reordering the island’s apple list does not bring eaten apples back. Police, wolves and chaos start fresh. Restarting also cancels open invitations and pending minigame transitions. The current shared island can also have the barn open.
- **Playing on another device.** A custom name also saves to the server. There are no accounts, so anyone using that name can continue the run. The game compares the local and server copies on connection, favouring progress when their timestamps are close. If the first server reply is slow, progress made while waiting stays separate even across reloads. A fresh run does not replace a better server save just because it has a newer timestamp. An explicit restart still takes precedence. The default names “Älg” and “Anonym älg” save only on the device. The server forgets saves after 30 days of inactivity.
- **Recent chat:** when you join, the chat shows up to the last 40 messages from the past 24 hours, so you can see what people were talking about.
- **Experimental proximity voice chat (beta):** opt-in proximity voice chat relayed through the multiplayer server (no peer-to-peer connections and no player IP addresses shared with other players), also only shown when connected to the server. Players join or mute with **V** (or the **Röst (beta)** button in the HUD / Pause menu). Audio is compressed to lightweight 12 kHz IMA-ADPCM frames only while speaking, and the server only forwards voice to opted-in players within 95 m who are not in a minigame (never stored). The outgoing microphone is muted automatically when nobody opted-in is nearby, while in a minigame or end screen, or when game sound is muted. Incoming voices fade smoothly with distance (full volume up to 10 m, fading out by 85 m) with stereo left/right panning, and show a speaker icon next to the talking player's name tag. Headphones are recommended to avoid echo.
- The multiplayer server is a small relay in `server/`, hosted on **Forsum Cloud**. It passes elk positions and shared vehicle movement along (10 times a second), relays kind-filtered chat messages, keeps saved elks and the last day's chat (in PostgreSQL on Forsum Cloud when the app is linked to a database, otherwise in memory until it restarts), and forwards binary proximity voice frames strictly between nearby opted-in players.

## 8. Hosting

- **GitHub repo:** `ghosthugger/Elk-on-Bolms-`
- **GitHub Pages:** https://ghosthugger.github.io/Elk-on-Bolms-/
- The **plain link, without any version parameter, must always start the newest version** of the game.
- **Lost 3D graphics:** a phone can take the graphics memory back, for example when the game has been in the background. The world then freezes and a card says so. The page reloads when the browser gives the graphics back, or when you tap the card, and starting again continues the same run on this device (same spot, apples, time and health), with or without multiplayer. Police, wolves and the chaos score start fresh.

## 9. Gameplay from Erik's pull requests

The intent of Erik's PRs #1–#3, which build on the above. The world size in PR #3 has since been replaced by the owner's 1:1 decision.

### Controls and camera (PR #1)
- On desktop the pointer is locked for mouse look. Esc releases the cursor and pauses (in a minigame Esc leaves the minigame instead).
- The key bar at the bottom shows the keys for what the elk is doing: walking, driving the tractor, rowing Titanic, driving the Ryds 460 or picking kantareller (there Esc ends the contest, and "Att göra" is hidden until it is over). On a phone the messages explain the touch controls instead.
- **Spela igen** always starts a new run straight away, without reloading the page.
- Full phone touch controls: joystick, look-drag, and buttons for ram, bellow/call, jump, zoom and pause.
- The minimap and the big map write place names sharply at every zoom. Names, landmark labels and the arrows at the edge never cover each other, the icon of a place or the elk's own arrow, and villages come before small names. On a phone held sideways, and in a low window, the big map lies down beside the counters and below the stars, and the key bar stays in view. The game goes on behind the map, so warnings and messages are shown on top of it.
- The camera does not clip through trees or let them vanish. A tree between the camera and the elk is see-through right in front of the elk, so the elk can always be seen.
- The camera stops at walls. With a wall right behind the elk it goes on into the house, up to 4.5 m from the elk, and the part of the house that is in the way is cut away, so the elk is never hidden behind a wall, a roof or a porch roof. Only the house itself is cut away, never something standing beside it, such as Urban's tractor outside its barn.

### Nature (PR #1)
- Rich Swedish nature: spruce, birch and pine; grass, wildflowers, ferns, bushes, mossy boulders, reeds; forest trails ("skogsstigar").
- Swedish buildings, dry-stone walls, a sky with a horizon, and the lake.

### Apples (PR #1)
- Collect apples around the island. The leaderboard counts apples plus the run time.
- There are **30 apples** on the map, and a full run means eating **25** of them (as in Erik's version), so you don't have to find every one.

### Police (PR #1)
- A GTA-style 1–5 star wanted system with Swedish police ("Polis"):
  - Police cars and officers on foot.
  - Off-road rangers with tranquilliser darts.
  - A helicopter with a searchlight at the highest levels.

### Wolves (PR #1)
- Roaming grey wolves as an independent danger.
- They are scared off by antler rams and car alarms.

### Destruction and sound (PR #1)
- Things you can break: mailboxes, fences, signs, crates, parked Volvos.
- Procedural sound effects: hoofsteps, smashes, the elk's bellow, sirens, a helicopter, wolves.

### Peaceful or outlaw play (PR #2)
- Collecting wild apples never brings the police, so the game can be played peacefully.
- Robbing villagers with the bellow or the antler ram is rewarded with bonus apples and a fika cinnamon bun (kanelbulle), which gives a turbo gallop. It also calls the police.
- Taking apples from a yard only causes trouble if a local sees it.
- Small accidental bumps give a "neighbours are watching" warning instead of instant police.
- Villagers jump aside when the elk trots or gallops close past them, but they only call the police if the elk is wanted or has just been up to mischief. Passing people peacefully never brings the police.

### Escaping the police (PR #2)
- Police have vision cones that show on the radar.
- A "Spotted / Evading" countdown, which runs faster in deep forest and in the lake.
- Viking stone ship settings ("skeppssättningar") act as sanctuaries that clear your wanted level. In the game they are always called skeppssättningar, never domarringar. The standing stones are solid; the elk runs in between them. Each one stands on the ground, also on the slope at Änga berget.

### Phone fix (PR #2)
- Fast taps must not zoom the page.

### The island and the lake around it (PR #3)
- The whole island, with low-detail mainland shores around Lake Bolmen.
- The bridge (Bolmsöbron), the ferry (Bolmsöleden) with a yellow car ferry, and Bolmsö church.
- *Superseded by the owner:* in PR #3 the elk could not leave the island (roadworks on the bridge, a closed boom gate at the ferry, deep-water currents). Now the bridges and the ferry are open; see "Leaving the island" in section 4. Only the deep-water currents remain.
