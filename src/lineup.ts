// The channels and what each one airs: Shopify variant IDs only. Names, prices and stock are
// fetched live from Shop MCP when an item airs, because catalog text may be kept 24 hours at most.
// Picked by eye from tools/contact-sheet.html on Dec 20, 2026: famous products, in stock and priced in
// US dollars. The 3D models play on the turntable; the other products show the store's photo.
// Kid-size versions of adult shoes are left out, because the TV hides the size in the name.

export interface LineupChannel {
  number: number;
  name: string;
  /** The stage light and buttons. */
  color: string;
  /** Shopify variant IDs, aired in a new shuffle every cycle. */
  items: readonly string[];
}

export const CHANNELS: readonly LineupChannel[] = [
  {
    number: 3,
    name: 'Strange Home',
    color: '#A86BF0',
    items: [
      // 3D models
      'gid://shopify/ProductVariant/39870782832702', // Harry Potter Gryffindor candle
      'gid://shopify/ProductVariant/59984355295616', // Amanita mushroom lamp
      'gid://shopify/ProductVariant/20588014927936', // Rocket neon sign
      'gid://shopify/ProductVariant/20587959287872', // Lips neon sign
      'gid://shopify/ProductVariant/32281488982118', // Banana neon sign
      'gid://shopify/ProductVariant/59984353165696', // Tiffany cat lamp
      // Store photos
      'gid://shopify/ProductVariant/50874355286294', // Big Mouth Billy Bass
      'gid://shopify/ProductVariant/48299109220509', // Furby
      'gid://shopify/ProductVariant/58188246581329', // Pop Mart Labubu
      'gid://shopify/ProductVariant/52489643884833', // SMEG retro kettle
      'gid://shopify/ProductVariant/41645711032395', // BALMUDA The Toaster Pro
      'gid://shopify/ProductVariant/46030036664554', // Nanoleaf Shapes light panels
      'gid://shopify/ProductVariant/53285154554221', // Arcade1Up Ms. Pac-Man & Galaga cabinet
      'gid://shopify/ProductVariant/46246487064817', // Rubik's Cube
      'gid://shopify/ProductVariant/41611853824061', // Lava lamp
    ],
  },
  {
    number: 7,
    name: 'Too Expensive',
    color: '#E0B13A',
    items: [
      // 3D models
      'gid://shopify/ProductVariant/12058329186340', // La Marzocco Linea Mini R espresso machine
      'gid://shopify/ProductVariant/46707566412002', // Seiko Ballerina musical clock
      'gid://shopify/ProductVariant/59683540631897', // Gucci table lighter
      // Store photos
      'gid://shopify/ProductVariant/51677049717101', // Leica M11 camera
      'gid://shopify/ProductVariant/44170139795686', // Eames Lounge Chair and Ottoman
      'gid://shopify/ProductVariant/51603881492661', // Hasselblad X2D II camera
      'gid://shopify/ProductVariant/42478476197972', // Devialet Phantom Ultimate speaker
      'gid://shopify/ProductVariant/44236817924275', // Gibson Les Paul Standard
      'gid://shopify/ProductVariant/45940646215902', // Fender American Vintage II Stratocaster
      'gid://shopify/ProductVariant/40944462397534', // Onewheel GT S-Series
      'gid://shopify/ProductVariant/47323757412522', // SUPER73-R e-bike
      'gid://shopify/ProductVariant/42362560741549', // Teenage Engineering OP-1 Field
      'gid://shopify/ProductVariant/42380172755028', // McIntosh MA252 amplifier
      'gid://shopify/ProductVariant/48363753046200', // Technics SL-1200 turntable
      'gid://shopify/ProductVariant/51541039055170', // Brompton folding bike
    ],
  },
  {
    number: 11,
    name: 'Kicks & Shades',
    color: '#FF5C93',
    items: [
      // 3D models
      'gid://shopify/ProductVariant/48928610746667', // Nike SB Dunk Low
      'gid://shopify/ProductVariant/51047989051691', // Clipse x Adidas Samba
      'gid://shopify/ProductVariant/44983540383994', // Ray-Ban Wayfarer
      'gid://shopify/ProductVariant/44968955478266', // Ray-Ban Aviator
      'gid://shopify/ProductVariant/44973321978106', // Ray-Ban Scuderia Ferrari sunglasses
      'gid://shopify/ProductVariant/44966190842106', // Gentle Monster sunglasses
      'gid://shopify/ProductVariant/45041980408058', // Prada Symbole sunglasses
      'gid://shopify/ProductVariant/47397883085050', // Versace Medusa Biggie sunglasses
      'gid://shopify/ProductVariant/47294066655482', // Tom Ford sunglasses
      'gid://shopify/ProductVariant/46621517775098', // Saint Laurent sunglasses
      // Store photos
      'gid://shopify/ProductVariant/45790987518148', // Air Jordan 1 High Royal
      'gid://shopify/ProductVariant/39920052076615', // Birkenstock Boston clog
      'gid://shopify/ProductVariant/46842034094268', // Salomon XT-6
    ],
  },
  {
    number: 22,
    name: 'Pet Palace',
    color: '#FF8A2A',
    items: [
      // 3D models
      'gid://shopify/ProductVariant/43919061385412', // Versailles dog bed
      'gid://shopify/ProductVariant/39920206446781', // Cherry blossom cat tree
      'gid://shopify/ProductVariant/39920119939261', // Azalea cat tree
      'gid://shopify/ProductVariant/45601415495905', // Castle dog bed console
      // Store photos
      'gid://shopify/ProductVariant/42371758162081', // Litter-Robot 4
      'gid://shopify/ProductVariant/44026777501741', // Furbo Mini 360 pet camera
      'gid://shopify/ProductVariant/27880404910103', // KONG Extreme dog toy
      'gid://shopify/ProductVariant/37784654741702', // West Paw Toppl
      'gid://shopify/ProductVariant/12760701534271', // Wild One harness
      'gid://shopify/ProductVariant/34029628686395', // Snuggle Puppy
      'gid://shopify/ProductVariant/41670976045137', // Casper dog bed
      'gid://shopify/ProductVariant/39721954574413', // YETI Boomer dog bowl
      'gid://shopify/ProductVariant/41207348559955', // Ruffwear Front Range harness
      'gid://shopify/ProductVariant/46988995297567', // Chuckit! fetch wheel
    ],
  },
  {
    number: 33,
    name: 'Gadgets After Dark',
    color: '#2EC8F2',
    items: [
      // 3D models
      'gid://shopify/ProductVariant/56182811361653', // DJI Mini 4 Pro drone
      'gid://shopify/ProductVariant/44120592351466', // DJI Osmo Action 4 camera
      'gid://shopify/ProductVariant/47096840061239', // Bose Smart Ultra Soundbar
      // Store photos
      'gid://shopify/ProductVariant/31963814166622', // Analogue Pocket
      'gid://shopify/ProductVariant/40574980259912', // Polaroid Flip camera
      'gid://shopify/ProductVariant/43865805029450', // DJI Osmo Pocket 3
      'gid://shopify/ProductVariant/46714473971764', // Nintendo Switch 2
      'gid://shopify/ProductVariant/45071980396578', // AirPods Max 2
      'gid://shopify/ProductVariant/40381105963073', // Marshall Woburn III speaker
      'gid://shopify/ProductVariant/40273516265562', // Sonos Era 300
      'gid://shopify/ProductVariant/46803772637414', // Teenage Engineering Pocket Operator
      'gid://shopify/ProductVariant/40001214316649', // Instax Mini Evo camera
      'gid://shopify/ProductVariant/46924939428067', // Theragun Prime
    ],
  },
  {
    number: 44,
    name: 'Outdoors',
    color: '#3CC47A',
    items: [
      // 3D models
      'gid://shopify/ProductVariant/41366256582835', // The Boondocks Huey skateboard deck
      'gid://shopify/ProductVariant/43530795581652', // Stargazing bell tent
      'gid://shopify/ProductVariant/31702974070922', // Backpacking tent
      'gid://shopify/ProductVariant/44013744912', // Fuego gas grill
      'gid://shopify/ProductVariant/45420470960243', // Wired snowboard
      // Store photos
      'gid://shopify/ProductVariant/48761237831937', // Burton Custom snowboard
      'gid://shopify/ProductVariant/39541882716254', // Onewheel Pint X
      'gid://shopify/ProductVariant/53629480665272', // Weber Traveler grill
      'gid://shopify/ProductVariant/40696844222561', // Ooni Karu 2 pizza oven
      'gid://shopify/ProductVariant/32497510514735', // Solo Stove Bonfire fire pit
      'gid://shopify/ProductVariant/44560277799039', // Stanley Quencher tumbler
      'gid://shopify/ProductVariant/41999764881485', // YETI Roadie 24 cooler
      'gid://shopify/ProductVariant/50431676416302', // Big Green Egg
      'gid://shopify/ProductVariant/44500525875374', // Helinox Chair One
      'gid://shopify/ProductVariant/41821340532841', // GoPro HERO13 Black
    ],
  },
];

/** The channel a visitor lands on: the one with the most famous products on the turntable. */
export const DEFAULT_CHANNEL = 11;
