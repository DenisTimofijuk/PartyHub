// Original bilingual collection. One concept per line: English|Lithuanian|optional exact aliases.
// The compiled deck is server-only. Add specific aliases, not broad semantic equivalents.
export const wordRows: readonly [category: string, difficulty: 'easy' | 'hard', rows: string][] = [
  ['animals', 'easy', `
Cat|Katė
Dog|Šuo
Horse|Arklys
Cow|Karvė
Pig|Kiaulė
Sheep|Avis
Goat|Ožka
Rabbit|Triušis
Mouse|Pelė
Rat|Žiurkė
Squirrel|Voverė
Hedgehog|Ežys
Fox|Lapė
Wolf|Vilkas
Bear|Lokys|Meška
Lion|Liūtas
Tiger|Tigras
Elephant|Dramblys
Giraffe|Žirafa
Zebra|Zebras
Monkey|Beždžionė
Panda|Panda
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
Octopus|Aštuonkojis
Crab|Krabas
Penguin|Pingvinas
Owl|Pelėda
Duck|Antis
Goose|Žąsis
Rooster|Gaidys
Stork|Gandras
Swan|Gulbė
Parrot|Papūga
Eagle|Erelis
Butterfly|Drugelis|Drugys
Bee|Bitė
Ant|Skruzdėlė
Spider|Voras
Snail|Sraigė
Ladybug|Boružė|Ladybird
Dragonfly|Laumžirgis
`],
  ['animals', 'hard', `
Badger|Barsukas
Beaver|Bebras
Otter|Ūdra
Lynx|Lūšis
Bison|Stumbras
Moose|Briedis
Reindeer|Šiaurinis elnias
Mole|Kurmis
Bat|Šikšnosparnis
Ferret|Šeškas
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
Salmon|Lašiša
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
Strawberry|Braškė
Raspberry|Avietė
Blueberry|Šilauogė
Cherry|Vyšnia
Grape|Vynuogė|Vynuogės
Watermelon|Arbūzas
Peach|Persikas
Plum|Slyva
Pineapple|Ananasas
Carrot|Morka
Potato|Bulvė
Tomato|Pomidoras
Cucumber|Agurkas
Onion|Svogūnas
Garlic|Česnakas
Cabbage|Kopūstas
Pumpkin|Moliūgas
Pea|Žirnis|Žirniai
Bean|Pupelė|Pupelės
Corn|Kukurūzai|Maize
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
Cake|Tortas
Tea|Arbata
Coffee|Kava
Juice|Sultys
Lemonade|Limonadas
Yogurt|Jogurtas|Yoghurt
`],
  ['food', 'hard', `
Beetroot|Burokėlis|Beet
Radish|Ridikėlis
Leek|Poras
Parsley|Petražolė
Dill|Krapai
Basil|Bazilikas
Mint|Mėta
Cinnamon|Cinamonas
Vanilla|Vanilė
Ginger|Imbieras
Mustard|Garstyčios
Vinegar|Actas
Buckwheat|Grikiai
Oats|Avižos
Barley|Miežiai
Lentils|Lęšiai
Apricot|Abrikosas
Fig|Figa
Pomegranate|Granatas
Cranberry|Spanguolė
Gooseberry|Agrastas
Hazelnut|Lazdyno riešutas
Almond|Migdolas
Walnut|Graikinis riešutas
Kefir|Kefyras
Cottage cheese|Varškė
Sauerkraut|Rauginti kopūstai
Marmalade|Marmeladas
Croissant|Kruasanas
Dumpling|Virtinis|Virtiniai
`],
  ['objects', 'easy', `
Table|Stalas
Chair|Kėdė
Bed|Lova
Pillow|Pagalvė
Blanket|Antklodė
Sofa|Sofa|Couch
Carpet|Kilimas|Rug
Curtain|Užuolaida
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
Sponge|Kempinė
Soap|Muilas
Towel|Rankšluostis
Toothbrush|Dantų šepetėlis
Comb|Šukos
Scissors|Žirklės
Needle|Adata
Thread|Siūlas
Button|Saga
Zipper|Užtrauktukas|Zip
Sock|Kojinė
Shoe|Batas
Hat|Kepurė
Scarf|Šalikas
Glove|Pirštinė
Crown|Karūna
Ring|Žiedas
Necklace|Vėrinys|Kaklo papuošalas
Umbrella|Skėtis
Backpack|Kuprinė|Rucksack
Suitcase|Lagaminas
Bottle|Butelis
Cup|Puodelis
Plate|Lėkštė
Bowl|Dubuo
Spoon|Šaukštas
Fork|Šakutė
Knife|Peilis
Kettle|Virdulys
Pan|Keptuvė|Frying pan
Pot|Puodas
Jar|Stiklainis
Vase|Vaza
Basket|Krepšys
Box|Dėžė
Envelope|Vokas
Book|Knyga
Notebook|Sąsiuvinis
Pencil|Pieštukas
Pen|Rašiklis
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
`],
  ['objects', 'hard', `
Thimble|Antpirštis
Hourglass|Smėlio laikrodis
Compass|Kompasas
Binoculars|Žiūronai
Magnifying glass|Didinamasis stiklas|Lupa
Thermometer|Termometras
Corkscrew|Kamščiatraukis
Colander|Kiaurasamtis
Ladle|Samtis
Mortar|Grūstuvė
Funnel|Piltuvas
Sieve|Sietas
Grater|Tarka
Tongs|Žnyplės
Rolling pin|Kočėlas
Chisel|Kaltas
Wrench|Veržliaraktis|Spanner
Pliers|Replės
Hinge|Vyris
Latch|Skląstis
Padlock|Pakabinama spyna
Anvil|Priekalas
Pulley|Skridinys
Spring coil|Spyruoklė
Gasket|Tarpinė
Goggles|Apsauginiai akiniai
Harness|Pakinktai
Saddle|Balnas
Bookend|Knygų atrama
Coaster|Puodelio padėkliukas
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
Lightning|Žaibas
Thunder|Griaustinis
Sea|Jūra
Ocean|Vandenynas
Lake|Ežeras
River|Upė
Stream|Upelis|Brook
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
Clay|Molis
Fire|Ugnis
Smoke|Dūmai
Tree|Medis
Leaf|Lapas
Branch|Šaka
Root|Šaknis
Flower|Gėlė
Grass|Žolė
Mushroom|Grybas
Seed|Sėkla
Acorn|Gilė
Rose|Rožė
Tulip|Tulpė
Sunflower|Saulėgrąža
`],
  ['nature', 'hard', `
Glacier|Ledynas
Avalanche|Lavina
Volcano|Ugnikalnis|Vulkanas
Lava|Lava
Geyser|Geizeris
Waterfall|Krioklys
Delta|Delta|Upės delta
Lagoon|Lagūna
Isthmus|Sąsmauka
Reef|Rifas
Swamp|Pelkė|Marsh
Dune|Kopa
Cliff|Skardis
Canyon|Kanjonas
Crater|Krateris
Meteor|Meteoras
Comet|Kometa
Eclipse|Užtemimas
Aurora|Pašvaistė
Hail|Kruša
Dew|Rasa
Frost|Šerkšnas
Pollen|Žiedadulkės
Fern|Papartis
Moss|Samanos
Birch|Beržas
Oak|Ąžuolas
Spruce|Eglė
Pine tree|Pušis|Pine
Willow|Gluosnis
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
Barn|Tvartas
School|Mokykla
Library|Biblioteka
Museum|Muziejus
Cinema|Kino teatras|Movie theater
Theater|Teatras|Theatre
Restaurant|Restoranas
Café|Kavinė|Cafe
Bakery|Kepykla
Market|Turgus
Shop|Parduotuvė|Store
Pharmacy|Vaistinė|Drugstore
Hospital|Ligoninė
Hotel|Viešbutis
Airport|Oro uostas
Station|Stotis
Harbor|Uostas|Harbour
Bridge|Tiltas
Tunnel|Tunelis
Church|Bažnyčia
Castle|Pilis
Playground|Žaidimų aikštelė
`],
  ['places', 'hard', `
Lighthouse|Švyturys
Observatory|Observatorija
Planetarium|Planetariumas
Aquarium|Akvariumas
Greenhouse|Šiltnamis
Orchard|Vaismedžių sodas
Vineyard|Vynuogynas
Quarry|Karjeras
Mine|Kasykla|Šachta
Mill|Malūnas
Dam|Užtvanka
Reservoir|Vandens saugykla
Warehouse|Sandėlis
Attic|Palėpė
Cellar|Rūsys|Basement
Balcony|Balkonas
Courtyard|Kiemas
Alley|Skersgatvis
Crossroads|Kryžkelė|Sankryža
Suburb|Priemiestis
Embassy|Ambasada
Border|Valstybės siena|Siena
Courtroom|Teismo salė
Monastery|Vienuolynas
Cemetery|Kapinės|Graveyard
Campground|Stovyklavietė|Campsite
Pier|Prieplauka
Fountain|Fontanas
Archipelago|Salynas|Archipelagas
Peninsula|Pusiasalis
`],
  ['jobs', 'easy', `
Teacher|Mokytojas|Mokytoja
Doctor|Gydytojas|Gydytoja
Nurse|Slaugytojas|Slaugytoja
Dentist|Odontologas|Odontologė
Cook|Virėjas|Virėja
Baker|Kepėjas|Kepėja
Driver|Vairuotojas|Vairuotoja
Pilot|Pilotas|Pilotė
Sailor|Jūreivis|Jūreivė
Farmer|Ūkininkas|Ūkininkė
Fisher|Žvejys|Žvejė|Fisherman
Gardener|Sodininkas|Sodininkė
Carpenter|Dailidė
Builder|Statybininkas|Statybininkė
Firefighter|Ugniagesys|Ugniagesė
Police officer|Policininkas|Policininkė
Soldier|Kareivis|Kareivė|Karys
Singer|Dainininkas|Dainininkė
Dancer|Šokėjas|Šokėja
Actor|Aktorius|Aktorė|Actress
Writer|Rašytojas|Rašytoja
Artist|Menininkas|Menininkė
Photographer|Fotografas|Fotografė
Hairdresser|Kirpėjas|Kirpėja
Waiter|Padavėjas|Padavėja|Waitress
`],
  ['jobs', 'hard', `
Architect|Architektas|Architektė
Archaeologist|Archeologas|Archeologė
Astronaut|Astronautas|Astronautė|Kosmonautas
Astronomer|Astronomas|Astronomė
Meteorologist|Meteorologas|Meteorologė
Chemist|Chemikas|Chemikė
Detective|Detektyvas|Detektyvė
Judge|Teisėjas|Teisėja
Lawyer|Advokatas|Advokatė
Accountant|Buhalteris|Buhalterė
Journalist|Žurnalistas|Žurnalistė
Translator|Vertėjas|Vertėja
Librarian|Bibliotekininkas|Bibliotekininkė
Curator|Kuratorius|Kuratorė
Tailor|Siuvėjas|Siuvėja
Jeweler|Juvelyras|Juvelyrė|Jeweller
Florist|Floristas|Floristė
Blacksmith|Kalvis|Kalvė
Electrician|Elektrikas|Elektrikė
Plumber|Santechnikas|Santechnikė
Paramedic|Paramedikas|Paramedikė
Veterinarian|Veterinaras|Veterinarė|Vet
Courier|Kurjeris|Kurjerė
Conductor|Dirigentas|Dirigentė
Editor|Redaktorius|Redaktorė
`],
  ['technology', 'easy', `
Computer|Kompiuteris
Laptop|Nešiojamasis kompiuteris|Nešiojamas kompiuteris
Phone|Telefonas|Telephone
Tablet|Planšetė|Planšetinis kompiuteris
Keyboard|Klaviatūra
Screen|Ekranas
Printer|Spausdintuvas
Camera|Fotoaparatas|Fotokamera
Television|Televizorius|TV
Radio|Radijas
Headphones|Ausinės
Microphone|Mikrofonas|Mic
Speaker|Garsiakalbis|Kolonėlė
Remote control|Nuotolinio valdymo pultas|Remote|Pultelis
Battery|Baterija|Elementas
Charger|Įkroviklis|Pakrovėjas
Cable|Kabelis
Magnet|Magnetas
Robot|Robotas
Engine|Variklis|Motor
Bicycle|Dviratis|Bike
Train|Traukinys
Bus|Autobusas
Tractor|Traktorius
Helicopter|Sraigtasparnis
`],
  ['technology', 'hard', `
Drone|Dronas|Bepilotis
Satellite|Palydovas
Rocket|Raketa
Telescope|Teleskopas
Microscope|Mikroskopas
Projector|Projektorius
Scanner|Skeneris|Skaitytuvas
Modem|Modemas
Router|Maršrutizatorius
Antenna|Antena|Aerial
Circuit|Grandinė|Elektros grandinė
Switch|Jungiklis
Fuse|Saugiklis
Sensor|Jutiklis|Daviklis
Laser|Lazeris
Barcode|Brūkšninis kodas|Bar code
Pixel|Pikselis|Vaizdo taškas
Algorithm|Algoritmas
Password|Slaptažodis
Spreadsheet|Skaičiuoklė
Database|Duomenų bazė
Server|Serveris
Dynamo|Dinama
Turbine|Turbina
Gear|Krumpliaratis|Cog
`],
  ['activities', 'easy', `
Running|Bėgimas
Swimming|Plaukimas
Cycling|Važiavimas dviračiu
Football|Futbolas|Soccer
Basketball|Krepšinis
Volleyball|Tinklinis
Tennis|Tenisas
Boxing|Boksas
Hockey|Ledo ritulys
Skiing|Slidinėjimas
Skating|Čiuožimas
Dancing|Šokiai
Singing|Dainavimas
Drawing|Piešimas
Painting|Tapyba
Reading|Skaitymas
Camping|Stovyklavimas
Fishing|Žvejyba
Climbing|Laipiojimas
Chess|Šachmatai
Bowling|Boulingas
Picnic|Iškyla|Piknikas
Hide-and-seek|Slėpynės|Hide and seek
Knitting|Mezgimas
Gardening|Sodininkystė
`],
  ['activities', 'hard', `
Archery|Šaudymas iš lanko
Fencing|Fechtavimas
Rowing|Irklavimas
Sailing|Buriavimas
Surfing|Banglenčių sportas
Wrestling|Imtynės
Weightlifting|Sunkioji atletika
Gymnastics|Gimnastika
Badminton|Badmintonas
Billiards|Biliardas
Darts|Smiginis
Marathon|Maratonas
Triathlon|Triatlonas
Relay race|Estafetė|Relay
Orienteering|Orientavimosi sportas
Scuba diving|Nardymas su akvalangu
Skateboarding|Važiavimas riedlente
Snowboarding|Snieglenčių sportas
Parachuting|Šuoliai parašiutu
Pottery|Puodininkystė|Keramika
Embroidery|Siuvinėjimas
Origami|Origamis|Origami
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
Surprise|Nuostaba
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
Distance|Atstumas
Weight|Svoris
Cold|Šaltis
Heat|Karštis
Light|Šviesa
Darkness|Tamsa
Sound|Garsas
Shadow|Šešėlis
Color|Spalva|Colour
Game|Žaidimas
Story|Pasakojimas
Holiday|Šventė
Secret|Paslaptis
`],
  ['ideas', 'hard', `
Curiosity|Smalsumas
Patience|Kantrybė
Courage|Drąsa|Bravery
Trust|Pasitikėjimas
Honesty|Sąžiningumas
Loyalty|Ištikimybė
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
Gratitude|Dėkingumas
Loneliness|Vienatvė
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
`],
];
