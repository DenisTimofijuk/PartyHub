// Original bilingual collection. One concept per line: English|Lithuanian|optional exact aliases.
// The compiled deck is server-only. Add specific aliases, not broad semantic equivalents.
export const wordRows: readonly [category: string, difficulty: 'easy' | 'hard', rows: string][] = [
  ['animals', 'easy', `
Cat|Katė
Dog|Šuo
Horse|Arklys
Cow|Karvė|Cows|Karvės
Pig|Kiaulė
Sheep|Avis|Avys
Goat|Ožka
Rabbit|Triušis|Bunny|Triušiai
Mouse|Pelė|Mice|Pelės
Rat|Žiurkė
Squirrel|Voverė
Fox|Lapė
Wolf|Vilkas
Bear|Lokys|Meška
Lion|Liūtas
Tiger|Tigras
Elephant|Dramblys
Giraffe|Žirafa
Zebra|Zebras
Monkey|Beždžionė
Panda|Panda|Giant panda|Didžioji panda
Kangaroo|Kengūra
Camel|Kupranugaris
Donkey|Asilas
Frog|Varlė
Turtle|Vėžlys
Snake|Gyvatė
Crocodile|Krokodilas
Shark|Ryklys
Dolphin|Delfinas
Whale|Banginis
Crab|Krabas
Penguin|Pingvinas
Owl|Pelėda
Duck|Antis|Ducks|Antys
Goose|Žąsis|Geese|Žąsys
Rooster|Gaidys|Cockerel
Stork|Gandras
Swan|Gulbė
Parrot|Papūga
Eagle|Erelis
Butterfly|Drugelis|Drugys|Drugeliai
Bee|Bitė|Bees|Bitės
Ant|Skruzdėlė
Spider|Voras
Snail|Sraigė
Ladybug|Boružė|Ladybird|Lady beetle
Dragonfly|Laumžirgis
Beaver|Bebras
Salmon|Lašiša
Hedgehog|Ežys
Octopus|Aštuonkojis|Octopuses|Octopi|Aštuonkojai
`],
  ['animals', 'hard', `
Badger|Barsukas
Otter|Ūdra
Lynx|Lūšis
Bison|Stumbras|European bison|Wisent
Moose|Briedis|Eurasian elk
Reindeer|Šiaurinis elnias|Caribou
Mole|Kurmis
Bat|Šikšnosparnis
Ferret|Šeškas|Domestic ferret|Naminis šeškas
Walrus|Vėplys
Seal|Ruonis
Pelican|Pelikanas
Flamingo|Flamingas
Peacock|Povas
Woodpecker|Genys
Swallow|Kregždė
Nightingale|Lakštingala
Magpie|Šarka
Heron|Garnys
Ostrich|Strutis
Pike|Lydeka
Eel|Ungurys
Lobster|Omaras
Jellyfish|Medūza
Chameleon|Chameleonas
Iguana|Iguana
Scorpion|Skorpionas
Grasshopper|Žiogas
`],
  ['food', 'easy', `
Apple|Obuolys
Pear|Kriaušė
Banana|Bananas
Orange|Apelsinas
Lemon|Citrina
Strawberry|Braškė|Strawberries|Braškės
Blueberry|Šilauogė|Blueberries|Šilauogės
Cherry|Vyšnia
Grape|Vynuogė|Grapes|Vynuogės
Watermelon|Arbūzas
Peach|Persikas
Plum|Slyva
Pineapple|Ananasas
Carrot|Morka
Potato|Bulvė
Tomato|Pomidoras
Cucumber|Agurkas
Onion|Svogūnas
Garlic|Česnakas|Česnakai
Cabbage|Kopūstas
Pumpkin|Moliūgas
Pea|Žirnis|Peas|Žirniai
Bean|Pupelė|Beans|Pupelės
Corn|Kukurūzai|Maize|Sweetcorn|Sweet corn
Bread|Duona
Butter|Sviestas
Cheese|Sūris
Milk|Pienas
Egg|Kiaušinis
Honey|Medus
Salt|Druska
Sugar|Cukrus
Flour|Miltai
Rice|Ryžiai
Pasta|Makaronai
Soup|Sriuba
Sandwich|Sumuštinis
Pizza|Pica
Pancake|Blynas|Blynai
Waffle|Vaflis
Chocolate|Šokoladas
Cookie|Sausainis|Biscuit
Ice cream|Ledai
Cake|Tortas|Layer cake
Tea|Arbata
Coffee|Kava
Juice|Sultys
Lemonade|Limonadas|Citrininis limonadas
Yogurt|Jogurtas|Yoghurt|Yoghourt
Cinnamon|Cinamonas
Mustard|Garstyčios|Garstyčių padažas
Raspberry|Avietė
`],
  ['food', 'hard', `
Beetroot|Burokėlis|Beet
Radish|Ridikėlis
Leek|Poras|Leeks|Porai
Parsley|Petražolė|Petražolės
Dill|Krapai|Krapas
Basil|Bazilikas
Mint|Mėta
Vanilla|Vanilė
Ginger|Imbieras
Vinegar|Actas
Buckwheat|Grikiai
Oats|Avižos|Oat|Aviža
Barley|Miežiai
Lentils|Lęšiai|Lentil|Lęšis
Apricot|Abrikosas
Fig|Figa|Figs|Figos
Pomegranate|Granatas|Granato vaisius
Cranberry|Spanguolė|Cranberries|Spanguolės
Gooseberry|Agrastas|Gooseberries|Agrastai
Hazelnut|Lazdyno riešutas
Almond|Migdolas
Walnut|Graikinis riešutas
Kefir|Kefyras
Curd cheese|Varškė|Quark
Sauerkraut|Rauginti kopūstai
Jam|Uogienė|Fruit jam
Croissant|Kruasanas
Dumpling|Virtinis|Dumplings|Virtiniai
`],
  ['objects', 'easy', `
Table|Stalas
Chair|Kėdė
Bed|Lova
Pillow|Pagalvė
Blanket|Antklodė
Sofa|Sofa|Couch|Settee
Carpet|Kilimas|Rug
Curtain|Užuolaida|Curtains|Užuolaidos
Window|Langas
Door|Durys
Mirror|Veidrodis
Clock|Laikrodis
Candle|Žvakė
Lantern|Žibintas
Key|Raktas
Lock|Spyna
Bucket|Kibiras
Broom|Šluota
Sponge|Kempinė|Kempinėlė
Soap|Muilas
Towel|Rankšluostis
Toothbrush|Dantų šepetėlis
Comb|Šukos
Scissors|Žirklės|Pair of scissors
Needle|Adata
Thread|Siūlas
Button|Saga
Sock|Kojinė|Socks|Kojinės
Shoe|Batas|Shoes|Batai
Hat|Kepurė
Scarf|Šalikas
Glove|Pirštinė|Gloves|Pirštinės
Crown|Karūna
Ring|Žiedas
Necklace|Vėrinys|Kaklo vėrinys|Kaklo papuošalas
Umbrella|Skėtis
Backpack|Kuprinė|Rucksack
Suitcase|Lagaminas
Bottle|Butelis
Cup|Puodelis|Mug
Plate|Lėkštė
Bowl|Dubuo
Spoon|Šaukštas
Fork|Šakutė
Knife|Peilis
Kettle|Virdulys
Pan|Keptuvė|Frying pan|Skillet|Frypan
Pot|Puodas|Cooking pot
Jar|Stiklainis
Vase|Vaza
Basket|Pintinė|Krepšys|Pintas krepšys
Box|Dėžė
Envelope|Vokas
Book|Knyga
Notebook|Sąsiuvinis
Pencil|Pieštukas
Pen|Rašiklis|Tušinukas
Paintbrush|Teptukas
Ruler|Liniuotė
Eraser|Trintukas|Rubber
Bell|Varpas
Balloon|Balionas
Flag|Vėliava
Rope|Virvė
Ladder|Kopėčios
Hammer|Plaktukas
Saw|Pjūklas
Shovel|Kastuvas|Spade
Wheelbarrow|Karutis
Thermometer|Termometras
Binoculars|Žiūronai
Zipper|Užtrauktukas|Zip|Zip fastener
`],
  ['objects', 'hard', `
Thimble|Antpirštis
Hourglass|Smėlio laikrodis|Sandglass
Compass|Kompasas
Magnifying glass|Lupa|Didinamasis stiklas|Magnifier
Corkscrew|Kamščiatraukis
Colander|Kiaurasamtis|Pasta strainer
Ladle|Samtis
Mortar|Grūstuvė|Pestle and mortar|Mortar and pestle
Funnel|Piltuvas|Piltuvėlis
Sieve|Sietas
Grater|Tarka
Tongs|Žnyplės|Virtuvinės žnyplės
Rolling pin|Kočėlas
Chisel|Kaltas
Wrench|Veržliaraktis|Spanner
Pliers|Replės|Pair of pliers
Hinge|Vyris
Latch|Skląstis
Tweezers|Pincetas
Anvil|Priekalas
Pulley|Skridinys
Spring|Spyruoklė|Coil spring|Spring coil
Stencil|Trafaretas
Goggles|Apsauginiai akiniai|Safety goggles|Protective goggles|Saugos akiniai
Horseshoe|Pasaga|Horse shoe
Saddle|Balnas|Horse saddle
Bookmark|Skirtukas|Knygos skirtukas|Book marker
Coaster|Padėkliukas|Puodelio padėkliukas|Gėrimų padėkliukas|Drink coaster
`],
  ['nature', 'easy', `
Sun|Saulė
Moon|Mėnulis
Star|Žvaigždė
Sky|Dangus
Cloud|Debesis
Rain|Lietus
Snow|Sniegas
Ice|Ledas
Wind|Vėjas
Fog|Rūkas|Mist
Rainbow|Vaivorykštė
Storm|Audra
Lightning|Žaibas|Lightning bolt
Thunder|Griaustinis
Sea|Jūra
Ocean|Vandenynas
Lake|Ežeras
River|Upė
Stream|Upelis|Brook|Creek
Island|Sala
Beach|Paplūdimys
Wave|Banga
Mountain|Kalnas
Hill|Kalva
Forest|Miškas
Meadow|Pieva
Desert|Dykuma
Cave|Urvas|Cavern
Stone|Akmuo|Rock
Sand|Smėlis
Mud|Purvas
Fire|Ugnis
Smoke|Dūmai
Tree|Medis
Leaf|Lapas|Leaves|Medžio lapas
Branch|Šaka
Root|Šaknis
Flower|Gėlė
Grass|Žolė
Mushroom|Grybas|Mushrooms|Grybai
Seed|Sėkla
Rose|Rožė
Tulip|Tulpė
Sunflower|Saulėgrąža
Waterfall|Krioklys
Volcano|Ugnikalnis|Vulkanas
Clay|Molis
`],
  ['nature', 'hard', `
Glacier|Ledynas
Avalanche|Lavina
Lava|Lava
Geyser|Geizeris
Delta|Delta|Upės delta|River delta
Lagoon|Lagūna
Oasis|Oazė
Reef|Rifas
Swamp|Pelkė|Marsh
Dune|Kopa
Cliff|Skardis
Canyon|Kanjonas
Crater|Krateris
Meteor|Meteoras
Comet|Kometa
Eclipse|Užtemimas|Saulės užtemimas|Mėnulio užtemimas|Solar eclipse|Lunar eclipse
Aurora|Poliarinė pašvaistė|Pašvaistė|Šiaurės pašvaistė|Pietų pašvaistė|Northern lights|Southern lights|Polar lights|Aurora borealis|Aurora australis
Hail|Kruša
Dew|Rasa
Frost|Šerkšnas|Hoarfrost|Hoar frost
Pollen|Žiedadulkės
Fern|Papartis
Moss|Samanos
Birch|Beržas|Birch tree
Oak|Ąžuolas|Oak tree
Spruce|Eglė|Spruce tree
Pine|Pušis|Pine tree
Willow|Gluosnis|Willow tree
Acorn|Gilė|Ąžuolo gilė
`],
  ['places', 'easy', `
House|Namas
Apartment|Butas|Flat
Kitchen|Virtuvė
Bathroom|Vonios kambarys
Bedroom|Miegamasis
Garage|Garažas
Garden|Sodas
Farm|Ūkis
Barn|Daržinė|Hay barn
School|Mokykla
Library|Biblioteka
Museum|Muziejus
Cinema|Kinas|Kino teatras|Movie theater|Movie theatre
Theater|Teatras|Theatre
Restaurant|Restoranas
Café|Kavinė|Coffee shop|Coffeehouse
Bakery|Kepykla|Bakeshop|Duonos kepykla
Market|Turgus
Shop|Parduotuvė|Store
Hospital|Ligoninė
Hotel|Viešbutis
Airport|Oro uostas
Station|Stotis|Train station|Railway station|Geležinkelio stotis
Harbor|Uostas|Harbour|Port|Seaport|Jūrų uostas
Bridge|Tiltas
Tunnel|Tunelis
Church|Bažnyčia|Church building
Castle|Pilis
Playground|Žaidimų aikštelė
Lighthouse|Švyturys
Fountain|Fontanas
Pharmacy|Vaistinė|Drugstore|Chemist’s shop
`],
  ['places', 'hard', `
Observatory|Observatorija
Planetarium|Planetariumas
Aquarium|Akvariumas|Fish tank
Greenhouse|Šiltnamis
Orchard|Vaismedžių sodas|Fruit orchard
Vineyard|Vynuogynas
Quarry|Karjeras
Mine|Kasykla
Mill|Malūnas
Dam|Užtvanka
Reservoir|Vandens saugykla|Vandens rezervuaras
Warehouse|Sandėlis
Attic|Palėpė|Loft
Cellar|Rūsys|Basement
Balcony|Balkonas
Courtyard|Kiemas|Vidinis kiemas
Alley|Skersgatvis|Alleyway
Crossroads|Kryžkelė|Sankryža|Intersection
Suburb|Priemiestis
Embassy|Ambasada
Border|Valstybės siena|Šalies siena|National border
Courtroom|Teismo salė|Teismo posėdžių salė
Monastery|Vienuolynas
Cemetery|Kapinės|Graveyard
Campground|Stovyklavietė|Campsite
Pier|Prieplauka
Archipelago|Salynas|Archipelagas
Peninsula|Pusiasalis
`],
  ['jobs', 'easy', `
Teacher|Mokytojas|Mokytoja
Doctor|Gydytojas|Gydytoja
Nurse|Slaugytojas|Slaugytoja
Dentist|Odontologas|Odontologė|Dantistas|Dantistė|Dantų gydytojas|Dantų gydytoja
Cook|Virėjas|Virėja
Baker|Kepėjas|Kepėja
Driver|Vairuotojas|Vairuotoja
Pilot|Pilotas|Pilotė|Lakūnas|Lakūnė
Farmer|Ūkininkas|Ūkininkė
Fisher|Žvejys|Žvejė|Fisherman|Fisherwoman
Gardener|Sodininkas|Sodininkė
Carpenter|Dailidė|Stalius|Stalė
Builder|Statybininkas|Statybininkė
Firefighter|Ugniagesys|Ugniagesė|Fireman|Firewoman|Gaisrininkas|Gaisrininkė
Police officer|Policininkas|Policininkė|Policeman|Policewoman|Cop
Soldier|Kareivis|Kareivė|Karys|Karė
Singer|Dainininkas|Dainininkė
Dancer|Šokėjas|Šokėja
Actor|Aktorius|Aktorė|Actress
Writer|Rašytojas|Rašytoja
Artist|Menininkas|Menininkė
Photographer|Fotografas|Fotografė
Hairdresser|Kirpėjas|Kirpėja
Waiter|Padavėjas|Padavėja|Waitress|Restaurant server
Electrician|Elektrikas|Elektrikė
Plumber|Santechnikas|Santechnikė
Sailor|Jūreivis|Jūreivė|Seaman
`],
  ['jobs', 'hard', `
Architect|Architektas|Architektė
Archaeologist|Archeologas|Archeologė|Archeologist
Astronaut|Astronautas|Astronautė|Kosmonautas|Kosmonautė|Cosmonaut
Astronomer|Astronomas|Astronomė
Meteorologist|Meteorologas|Meteorologė
Chemist|Chemikas|Chemikė
Detective|Detektyvas|Detektyvė|Seklys|Seklė
Judge|Teisėjas|Teisėja
Lawyer|Teisininkas|Teisininkė|Advokatas|Advokatė|Attorney
Accountant|Buhalteris|Buhalterė
Journalist|Žurnalistas|Žurnalistė
Translator|Vertėjas|Vertėja
Librarian|Bibliotekininkas|Bibliotekininkė
Curator|Kuratorius|Kuratorė
Tailor|Siuvėjas|Siuvėja
Jeweler|Juvelyras|Juvelyrė|Jeweller|Auksakalys|Auksakalė
Florist|Floristas|Floristė|Gėlininkas|Gėlininkė
Blacksmith|Kalvis|Kalvė
Paramedic|Paramedikas|Paramedikė
Veterinarian|Veterinaras|Veterinarė|Vet|Veterinary surgeon|Veterinarijos gydytojas|Veterinarijos gydytoja
Courier|Kurjeris|Kurjerė
Conductor|Dirigentas|Dirigentė|Orchestra conductor
Editor|Redaktorius|Redaktorė
`],
  ['technology', 'easy', `
Computer|Kompiuteris
Laptop|Nešiojamasis kompiuteris|Nešiojamas kompiuteris
Phone|Telefonas|Telephone
Tablet|Planšetė|Planšetinis kompiuteris
Keyboard|Klaviatūra
Screen|Ekranas|Display
Printer|Spausdintuvas
Camera|Fotoaparatas|Fotokamera
Television|Televizorius|TV|TV set
Radio|Radijas
Headphones|Ausinės
Microphone|Mikrofonas|Mic
Speaker|Garsiakalbis|Kolonėlė
Remote control|Pultelis|Remote|Nuotolinio valdymo pultas|Valdymo pultelis
Battery|Baterija|Elementas
Charger|Įkroviklis|Kroviklis|Pakrovėjas
Cable|Kabelis
Robot|Robotas
Engine|Variklis|Motor
Bicycle|Dviratis|Bike
Train|Traukinys
Bus|Autobusas
Tractor|Traktorius
Helicopter|Sraigtasparnis|Chopper
Microscope|Mikroskopas
Magnet|Magnetas
`],
  ['technology', 'hard', `
Drone|Dronas|Bepilotis orlaivis|Bepilotis
Rocket|Raketa
Telescope|Teleskopas
Projector|Projektorius
Scanner|Skaitytuvas|Skeneris|Document scanner
Modem|Modemas
Router|Maršrutizatorius|Tinklo maršrutizatorius
Antenna|Antena|Aerial
Circuit|Elektros grandinė|Electrical circuit
Switch|Jungiklis
Fuse|Saugiklis
Sensor|Jutiklis|Daviklis
Laser|Lazeris
Barcode|Brūkšninis kodas|Bar code
Pixel|Pikselis|Vaizdo taškas
Algorithm|Algoritmas
Password|Slaptažodis
Spreadsheet|Skaičiuoklė|Elektroninė skaičiuoklė
Database|Duomenų bazė
Server|Serveris
Joystick|Vairalazdė|Joy stick
Turbine|Turbina
Gear|Krumpliaratis|Cog
Satellite|Palydovas
`],
  ['activities', 'easy', `
Running|Bėgimas
Swimming|Plaukimas
Cycling|Važiavimas dviračiu|Biking
Football|Futbolas|Soccer
Basketball|Krepšinis
Volleyball|Tinklinis
Tennis|Tenisas
Boxing|Boksas
Ice hockey|Ledo ritulys|Hockey
Skiing|Slidinėjimas
Skating|Čiuožimas|Čiuožimas ant ledo|Ice skating
Dancing|Šokiai|Šokimas
Singing|Dainavimas
Drawing|Piešimas
Painting|Tapyba
Reading|Skaitymas
Camping|Stovyklavimas
Fishing|Žvejyba
Climbing|Laipiojimas
Chess|Šachmatai
Bowling|Boulingas|Tenpin bowling
Picnic|Iškyla|Piknikas
Hide-and-seek|Slėpynės|Hide and seek
Gardening|Sodininkystė
Badminton|Badmintonas
Darts|Smiginis
Knitting|Mezgimas
`],
  ['activities', 'hard', `
Archery|Šaudymas iš lanko
Fencing|Fechtavimas
Rowing|Irklavimas
Sailing|Buriavimas
Surfing|Banglenčių sportas|Wave surfing
Wrestling|Imtynės
Weightlifting|Sunkioji atletika|Weight lifting|Svorių kilnojimas
Gymnastics|Gimnastika
Billiards|Biliardas
Marathon|Maratonas
Triathlon|Triatlonas
Relay race|Estafetė|Relay
Orienteering|Orientavimosi sportas
Scuba diving|Nardymas su akvalangu|Scuba
Skateboarding|Važiavimas riedlente|Riedlenčių sportas
Snowboarding|Snieglenčių sportas|Čiuožimas snieglente
Parachuting|Šuoliai parašiutu|Šuolis parašiutu|Skydiving
Pottery|Puodininkystė|Puodų žiedimas
Embroidery|Siuvinėjimas
Origami|Origamis
Juggling|Žongliravimas
Whistling|Švilpavimas
Meditation|Meditacija
`],
  ['ideas', 'easy', `
Love|Meilė
Friendship|Draugystė
Fear|Baimė
Joy|Džiaugsmas
Sadness|Liūdesys
Anger|Pyktis
Surprise|Nuostaba|Nustebimas
Hope|Viltis
Luck|Sėkmė
Dream|Sapnas
Memory|Atmintis
Silence|Tyla
Noise|Triukšmas
Peace|Taika
War|Karas
Time|Laikas
Speed|Greitis
Weight|Svoris
Cold|Šaltis
Heat|Karštis
Light|Šviesa
Darkness|Tamsa
Sound|Garsas
Shadow|Šešėlis
Color|Spalva|Colour
Game|Žaidimas
Story|Pasakojimas|Istorija
Celebration|Šventė
Secret|Paslaptis
Curiosity|Smalsumas
Gratitude|Dėkingumas|Thankfulness
`],
  ['ideas', 'hard', `
Patience|Kantrybė
Courage|Drąsa|Bravery|Narsa
Trust|Pasitikėjimas
Honesty|Sąžiningumas
Loyalty|Ištikimybė|Lojalumas
Justice|Teisingumas
Freedom|Laisvė
Responsibility|Atsakomybė
Wisdom|Išmintis
Imagination|Vaizduotė
Inspiration|Įkvėpimas
Ambition|Ambicija
Empathy|Empatija
Envy|Pavydas
Pride|Pasididžiavimas
Shame|Gėda
Guilt|Kaltė
Loneliness|Vienatvė|Vienišumas
Nostalgia|Nostalgija
Tradition|Tradicija
Habit|Įprotis
Balance|Pusiausvyra
Chaos|Chaosas
Coincidence|Sutapimas
Paradox|Paradoksas
Rumor|Gandas|Rumour
Promise|Pažadas
Permission|Leidimas
Distance|Atstumas
`],
];
