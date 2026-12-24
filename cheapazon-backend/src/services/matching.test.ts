import test from 'node:test';
import assert from 'node:assert/strict';
import { isTrustedStore, mayHaveResult, parseTitle, scoreCandidate } from './matching';
import { isBook } from './mismatch';
import { normalizeTitle, readSpecs, smallestOption } from './titleText';

const accepts = (amazon: string, ali: string) => {
    const verdict = scoreCandidate(parseTitle(amazon), ali);
    return verdict.ok && verdict.score >= 0.45;
};

const KEYBOARD = 'Redragon K617 60% Wired RGB Gaming Keyboard, 61 Keys Hot-Swap Compact Mechanical Keyboard';
const WATCH = 'Smart Watch for Men Women, 1.85" Touch Screen Fitness Tracker with Heart Rate Sleep Monitor';

test('query keeps the product name and drops the brand', () => {
    assert.equal(parseTitle('ARZOPA Portable Monitor, 15.6 inch 1080P FHD Laptop Monitor').nouns[0], 'monitor');
    assert.ok(!parseTitle('ARZOPA Portable Monitor, 15.6 inch 1080P').query.includes('arzopa'));
    assert.equal(parseTitle('Hair Dryer Brush Blow Dryer Brush in One').nouns[0], 'hair dryer brush');
});

test('titles without punctuation, as extension v1.0.5 sends them, still work', () => {
    assert.equal(parseTitle('Magnetic Phone Holder for Car Strongest Magnet Car Phone Mount Dashboard').nouns[0], 'phone holder');
});

test('rejects accessories for the product', () => {
    assert.equal(accepts(KEYBOARD, 'Crystal Transparent Cherry Profile Keycaps For Mechanical Gaming Keyboard PC Key Caps'), false);
    assert.equal(accepts(KEYBOARD, '150PCS Switch for Keyboard 3Pin Dustproof Linear Tactile Silent Switches'), false);
    assert.equal(accepts('Portable Monitor 15.6 inch', 'Adjustable Monitor Stand Aluminum Riser'), false);
});

test('rejects the opposite feature and the wrong use', () => {
    assert.equal(accepts(WATCH, 'LIGE Lightweight Screenless Smart Watch for Android iOS Fitness Tracker Sports'), false);
    assert.equal(accepts('Magnetic Phone Holder for Car, Dashboard Mount', 'Magnetic Phone Holder Desktop Folding Aluminum'), false);
});

test('does not reject words that merely contain an accessory word', () => {
    assert.ok(accepts('Wireless Earbuds Bluetooth', 'Wireless Bluetooth Earbuds Standard Edition Built-in Battery Party Music'));
    assert.ok(accepts('Massage Gun Deep Tissue', 'Deep Tissue Massage Gun Muscle Recovery Percussion'));
});

test('accepts the same kind of product', () => {
    assert.ok(accepts(KEYBOARD, '60% K61 Wired Mini Mechanical Keyboard RGB Backlit Compact Gaming Office Keyboard'));
    assert.ok(accepts(WATCH, 'Smart Watch Men Women 1.85 inch HD AMOLED Full Touch Screen Heart Rate IP68'));
});

test('a well-known brand only matches the same brand', () => {
    const airpods = 'Apple AirPods Pro 2 Wireless Earbuds, Active Noise Cancellation';
    assert.equal(accepts(airpods, 'Baseus Bluetooth Headphones Wireless Earbuds Active Noise Cancellation'), false);
    assert.equal(accepts('LEGO Star Wars Millennium Falcon 75375', 'LED Light For Lego 75375 Star Wars Millennium Falcon'), false);
});

test('a well-known brand the Amazon item does not have is rejected', () => {
    const drill = 'AVID POWER 20V Cordless Electric Power Drill Driver Set 3/8" for Home DIY with 22 Accessories, Charger';
    assert.equal(accepts(drill, 'Dewalt DCD800 2000RPM Cordless Drill Driver 20V'), false);
    assert.equal(accepts(drill, '20V Cordless Drill Driver DEWALT DCD805 Brushless Electric Drill'), false);
    const verdict = (ali: string) => scoreCandidate(parseTitle(drill), ali);
    assert.ok(verdict('21V Cordless Drill Electric Power Drill Driver Set with Charger').ok);
    assert.ok(verdict('Brushless Cordless Drill Driver Compatible with Makita 18V Battery Electric Drill').ok);
    assert.ok(accepts('Wireless Gaming Mouse Tri-Mode PAW3395 26000 DPI', 'ATTACK SHARK X3 Wireless Gaming Mouse Tri-Mode PAW3395 26K DPI'));
});

test('well-known brands get no result, except from their own official store', () => {
    const shows = (title: string) => mayHaveResult(parseTitle(title));
    for (const title of ['DEWALT 20V MAX Cordless Drill Driver Kit DCD771C2', 'New Apple AirPods Pro 2 Wireless Earbuds', '2024 Apple iPad 10.9 inch Tablet',
        'Philips Sonicare ProtectiveClean 4100 Electric Toothbrush', 'BLACK+DECKER 20V Cordless Drill', 'Amazon Echo Dot Smart Speaker', 'Xiaomi Smart Band 9']) {
        assert.equal(shows(title), false, title);
    }
    for (const title of ['Anker Portable Charger 20000mAh Power Bank', 'ATTACK SHARK X3 Wireless Gaming Mouse', 'Apple Corer Slicer Peeler Stainless Steel',
        'Phone Case for Apple iPhone 15', 'Amazon Basics Laptop Stand', 'AVID POWER 20V Cordless Drill']) {
        assert.equal(shows(title), true, title);
    }
    const anker = parseTitle('Anker Portable Charger 20000mAh Power Bank');
    assert.equal(isTrustedStore(anker, 'ANKER Official Store'), true);
    assert.equal(isTrustedStore(anker, 'Anker Global Store'), false);
    assert.equal(isTrustedStore(anker, undefined), false);
    assert.equal(isTrustedStore(parseTitle('Laptop Stand Adjustable'), undefined), true);
});

test('a desk lamp is not a book light, and a drill is not a rotary hammer', () => {
    const lamp = 'LED Desk Lamp with Adjustable Arm, 3 Light Modes, Touch Control';
    assert.equal(accepts(lamp, '1 pcs USB Rechargeable Book Light 3 Color Adjustable LED Reading Lamp with Clamp Eye-Care Night Light for Bed, Study Desk'), false);
    assert.ok(accepts(lamp, 'LED Desk Lamp Touch Control 3 Light Modes Foldable Arm Dimmable Table Lamp Eye Protection Reading Lamp'));
    const drill = 'AVID POWER 20V Cordless Electric Power Drill Driver Set 3/8 with 22 Accessories, Charger';
    assert.equal(accepts(drill, 'Brushless Cordless Rotary Hammer Drill 26mm Four-speed Electric Hammer Power Tools For Dewalt 20V Battery'), false);
});

test('rejects another size and prefers the one with the same specs', () => {
    const tablet = 'Kids Tablet 10 inch Android 14, 4GB RAM 64GB ROM, WiFi 6, Dual Camera';
    assert.equal(accepts(tablet, 'BDF 7 Inch Kid Tablet Android 13, 4GB RAM 64GB ROM, Dual Camera'), false);

    const mouse = parseTitle('Wireless Gaming Mouse, Tri-Mode 2.4G/USB-C/Bluetooth, 26000 DPI PAW3395 Sensor');
    const same = scoreCandidate(mouse, 'ATTACK SHARK X3 Wireless Gaming Mouse Tri-Mode PAW3395 26K DPI Sensor');
    const cheaperGrade = scoreCandidate(mouse, 'Wireless Mouse Bluetooth 2.4G Type-C Tri-Mode 8000 DPI Gaming Mouse');
    assert.ok(same.ok && (!cheaperGrade.ok || same.fit > cheaperGrade.fit));
});

test('reads sizes in other units and the decimals extension v1.0.5 loses', () => {
    assert.deepEqual(readSpecs(normalizeTitle('Portable Monitor 15 6 inch')).get('inch'), [15.6]);
    assert.deepEqual(readSpecs(normalizeTitle('Gooseneck Kettle 0.8L')).get('ml'), [800]);
    assert.ok(accepts('Digital Kitchen Scale 22lb Stainless Steel', 'Electronic Kitchen Scale Stainless Steel 10kg Digital Food Scale'));
});

test('products outside the dictionary still have to share the product name', () => {
    const pad = 'Inflatable Sleeping Pad for Camping with Built-in Pump and Pillow';
    assert.equal(accepts(pad, 'PVC Kids Flight Sleeping Footrest Pillow Inflatable Travel Foot Rest Pillow Foot Pad'), false);
    assert.equal(accepts('Digital Picture Frame 10.1 inch WiFi', 'AC Adapter for Sony Digital Picture Photo Frame Power Supply'), false);
});

test('parts and decorations are not the product', () => {
    const blender = 'Saisi Purple Digital Display Portable Blender, 15 oz';
    assert.equal(accepts(blender, 'Purple cat cartoon character digital wallpaper, Furries in a Blender Poster Vintage Metal Tin sign'), false);
    assert.equal(accepts('Portable Personal 18 Oz Blender', 'Blender Sip Lid For Ninja Blast Portable Blender Cups 18 Oz'), false);
    assert.equal(accepts('Smoothie Blender, 48 oz Jar 650 W', '2pcs/set Blender Cutter Blade with Rubber Gasket Fits for Hamilton Beach Kitchen Blender'), false);
    assert.equal(accepts('XL Air Fryer 5-Qt, Nonstick Crisper Plate', 'For Ninja Foodi 11 Quart Air Fryer- 2PCS Grilling Pan Grill Plate Crisper Rack Tray'), false);
    assert.equal(accepts('Magic Bullet 4 Piece Personal Blender MBR-0401WM', 'Portable Fruit Juice Blenders Personal Electric Mini Bottle USB 6 Blades Juicer Cup'), false);
    assert.ok(accepts('Portable Blender 500Ml Usb Rechargeable Juicer With 6 Blades', '500ML Portable Blender with Lid Rechargeable Wireless Juicer 16 Stainless Blades USB Smoothie'));
});

/** Pairs the live server really returned on 2026-12-24. */
const rejects = (amazon: string, ali: string) => assert.equal(accepts(amazon, ali), false, `${amazon} -> ${ali}`);
const keeps = (amazon: string, ali: string) => assert.ok(accepts(amazon, ali), `${amazon} -> ${ali}`);

test('second-hand goods, spare parts and personal products do not replace an ordinary new one', () => {
    const vacuum = 'Cordless Vacuum Cleaner, 450W 38Kpa Stick Vacuum with LED Display, 55 Mins Runtime, for Hardwood Floor Carpet Pet Hair';
    rejects(vacuum, 'Refurbished AlloyMove By Erabros A05 550W Cordless Vacuum Cleaner 50KPa Strong Suction Handheld Stick Vacuum, LED Display (Refurbished)');
    rejects(vacuum, 'Wireless Handheld Vacuum Cleaner Cordless Handheld Chargeable Auto Vacuum for Home & Car & Pet Mini Vacuum Cleaner 50000Pa');
    keeps(vacuum, '550W Cordless Vacuum Cleaner 45KPa Handheld Stick Vacuum LED Display 60Min Runtime for Hardwood Floor Carpet Pet Hair');
    keeps('Cordless Stick Vacuum Cleaner (Renewed), LED Display', 'Refurbished Cordless Stick Vacuum Cleaner LED Display');

    const trimmer = 'Beard Trimmer for Men, Cordless Hair Clippers Electric Razor Grooming Kit, IPX7 Waterproof, USB Rechargeable';
    rejects(trimmer, "Electric Trimmer for Men's Groin Hair: Versatile Body Groomer and Waterproof Pubic Hair Trimmer with Replaceable Ceramic Blade");
    rejects(trimmer, 'Portable Electric Nose Hair Trimmer Painless Clipper for Men And Women Waterproof Ear & Eyebrow Trimmer for Face Hair Grooming');
    keeps(trimmer, "Vintage Men's Electric Hair Clipper Rechargeable Beard Trimmer with Foot Hair Trimmer Kit USB Fast Charging Hair Clipper");

    rejects('Carpet Cleaner Brush Electric Spin Scrubber, Cordless with 8 Replaceable Heads', 'Electric Carpet Floor Brush Head, Compatible with Xiaomi K10 G10 V8 Vacuum Cleaner Parts');
});

test('what the Amazon item promises has to be there', () => {
    const mount = 'Dual Monitor Mount, Adjustable Gas Spring Monitor Desk Arm Stand for Two 17 to 32 Inch Screens';
    rejects(mount, 'Gas Spring Single Monitor Arm Height Adjustable Swivel Desk Mount Clamp Fits 32 Inch Screen Ergonomic Computer Stand Home Office');
    rejects(mount, 'Monitor Arm Gas Spring Desk Mount for 17-32 Inch Screen Adjustable Stand');
    keeps(mount, 'Dual Monitor Arm Gas Spring Desk Mount Adjustable Stand for Two 17-32 Inch Screens');

    const extender = 'WiFi Extender Signal Booster, 1200Mbps Dual Band 5GHz/2.4GHz WiFi Repeater with Ethernet Port';
    rejects(extender, '1PCS New Upgraded WIFI Wireless Signal Booster Range Repeater 300Mbps 2.4GHz Stable Wall-Penetrating Network Coverage Mini WiFi Amplifier Signal Extender');
    keeps(extender, '1200Mbps Dual Band WiFi Extender, Wall Plugin WiFi Signal Booster with Ethernet Port, Wireless Range Repeater for Whole Home WiFi Coverage');

    const cam = 'Dash Cam Front and Rear, 4K Full HD Dash Camera for Cars, Built-in Wi-Fi GPS, Night Vision';
    keeps(cam, "4K 3-Channel Dash Cam with WiFi GPS 3.2'' IPS Screen Front Rear Inside View G-Sensor Night Vision Car DVR Car Accessories");
    rejects(cam, '4K Dash Cam Front WiFi GPS Car DVR Camera Night Vision Driving Recorder');

    const tablet = 'Kids Tablet 10 inch Android 13 Tablet for Kids, 4GB RAM 64GB ROM, Parental Control, WiFi, Shockproof Case';
    rejects(tablet, 'BUFO C11 10.1 Inch Android 15 Tablet PC RAM 64GB ROM Octa Core Processor HD LCD Screen');
    keeps(tablet, 'KT1007 Kids Tablet With Shockproof Protective Case 10.1 Inch Quad Core 64GB ROM Android 13 GO 5000mAh Battery Parental Control');
});

test('a small version is not the full-size product', () => {
    const humidifier = 'Humidifiers for Bedroom Large Room, 4L Cool Mist Top Fill Oil Diffuser with Nightlight, Quiet Ultrasonic';
    rejects(humidifier, 'Wood Grain Aromatherapy Diffuser USB Humidifier Desktop Air Purifier Aroma Cool Mist Difusor/Essential Oil Set');
    keeps(humidifier, 'ROUNY Air Humidifier, 4L Large Capacity Ultrasonic Humidifier with Low Water Protection, 360° & Quiet & BPA-Free, White');
    const tripod = 'Phone Tripod, 67" Extendable Cell Phone Tripod with Remote, Selfie Stick Tripod Stand Compatible with iPhone Android';
    rejects(tripod, 'Tripod For Cell Phone Magnetic Desktop Selfie Stick 360 Degree Rotatable Extendable Phone Stand With Wireless Remote For');
    keeps(tripod, '71" Phone Tripod and Selfie Stick, Portable All in One Extendable Cell Phone Tripod Stand, with Wireless Remote Control for iPhone');
    rejects('Dog Bed for Large Dogs, Orthopedic Washable Pet Bed with Removable Cover', 'All Season Dog House Style Bed - Removable Washable Pet Bed for Small Dogs Teddy Winter Warm Cat Dog House');
    rejects('Camping Tent 4 Person Instant Pop Up, Waterproof Family Tent', 'Foldable Instant Tent for 1 2 Person Camping Beach Waterproof Sun Shelter Automatic Open');
});

test('both sides of a size count, in inches or cm', () => {
    const pillow = 'Throw Pillows Insert (Pack of 2, White) - 18 x 18 Inches Bed and Couch Pillows';
    rejects(pillow, '2 Pack Cushion Insert Pillow 12x20 Inch, Lightweight Down Alternative Throw Pillow Insert, Soft Fluffy Pillow Core White');
    keeps(pillow, '2pcs Throw Pillow Insert 45x45cm White Soft Cushion Core Couch Bed Pillows');
    rejects('Fleece Throw Blanket for Couch Grey, 50x60 inches', 'Flannel Throw Blanket 80 by 60 Inch Fleece Soft Warm for Bed Sofa');
    rejects('Binoculars 12x42 for Adults High Powered', '20X50 High Powered Binoculars for Adults');
    keeps('Binoculars 12x42 for Adults High Powered', '12x42 Binoculars for Adults High Power HD Waterproof');
});

test('a listing with several sizes is read as the smallest, because the price can be for that one', () => {
    assert.equal(smallestOption('25/50/100 FT RGB LED Strip'), '25 FT RGB LED Strip');
    assert.equal(smallestOption('JOYFY 110/66/50 PCS Tiles'), 'JOYFY 50 PCS Tiles');
    assert.equal(smallestOption('Bath Rug, 40x60/50x80cm'), 'Bath Rug, 40x60cm');
    assert.equal(smallestOption('1-30M LED Strip'), '1M LED Strip');
    for (const same of ['1/2 inch Impact Wrench', 'USB C Cable 2M/6.6FT 4K 30/60Hz', '1.8-3.6m Fishing Rod', '110V/220V']) assert.equal(smallestOption(same), same);

    rejects('LED Strip Lights 100ft for Bedroom Decor with App Control Remote', '25/50/100 FT RGB LED Strip Lights, Application And Remote Control, Sync Music, for Bedroom');
    rejects('Magnetic Building Blocks Tiles 100 PCS, 3D STEM Magnet Toys Set', 'JOYFY 110/66/50 PCS Magnetic Building Tile 3D Magnet Tiles Toys Blocks Set');
    rejects('USB Flash Drive 128GB, USB 3.0 Thumb Drive High Speed', 'USB Flash Drive 128GB 64GB 32GB 16GB 3.0 High-Speed USB Memory Stick');
    rejects('Power Bank 20000mAh Portable Charger 22.5W Fast Charging', 'PD 22.5W 10000/20000mAh Fast Charging Power Bank Portable Charger');
    keeps('USB C to HDMI Cable 6.6ft, 4K@60Hz Type C to HDMI Cord', 'USB C To HDMI Cable 2M/6.6FT 4K 30/60Hz Type C To HDMI');
});

test('the price of one is not compared with the price of a pack', () => {
    const plug = 'Smart Plug 4 Pack, WiFi Outlet Works with Alexa and Google Home, 15A';
    rejects(plug, 'US WiFi Smart Plug Smart Outlet with Timer Voice Control Compatible with Alexa And Google Home');
    rejects(plug, '1/2/4PCS WiFi Smart Plug Outlet Works with Alexa Google Home');
    keeps(plug, '4PCS WiFi Smart Plug Outlet 15A Works with Alexa Google Home');
    keeps('Cat Water Fountain 2.8L Automatic with 3 Pack Filters', '2.8L Automatic Cat Water Fountain Pet Dispenser');
});

test('nothing that only works on 220 V', () => {
    const kettle = 'Electric Kettle, 1.7L Glass Hot Water Boiler with LED Light, Auto Shut-Off, 1500W';
    rejects(kettle, 'Sonifer SF-2153 1.7L Glass Electric Kettle 2200W Borosilicate 304 Stainless Steel Auto Shut-Off');
    rejects(kettle, 'Electric Kettle 1.7L Glass Water Boiler Auto Shut Off 220V EU Plug');
    keeps(kettle, '110V Electric Kettle High Borosilicate Glass Auto Shut Off 1.7L Water Boiler 1350W');
    const iron = 'Soldering Iron Kit, 60W 110V Adjustable Temperature Soldering Gun Kit with 5 Tips';
    keeps(iron, 'ANENG SL104 Electric Soldering Iron 60W Adjustable Temperature Kit 110V/220V Soldering Iron Tips');
    keeps(iron, 'JCD 60W Soldering Iron EU/US/UK PLUG 220V Adjustable Temperature Solder Iron Kit with Soldering Tips');
});

test('an accessory has to fit the same device', () => {
    const phone = 'Case for iPhone 15 Pro Max, Clear Magnetic Phone Case Compatible with MagSafe, Shockproof';
    rejects(phone, 'Joyroom For iPhone 17 Pro Max Case Magnetic Frosted Case Shockproof Matte Cover For iPhone 16 Pro Wireless Charger Magnet Cover');
    keeps(phone, 'Luxury Tech Woven for Magsafe Magnetic Phone Case for Iphone 18 17 16 15 Plus 14 13 12 11 Pro Max Wireless Charging Back Cover');
    keeps(phone, 'For iPhone 12-16 Pro Max Case Clear Magnetic Shockproof Phone Case For Magsafe');
    rejects(phone, 'LISEN for MagSafe Car Mount 360° Rotation Magnetic Phone Holder for Car for IPhone 15 14 13 12 Pro Max Plus Mini MagSafe Cases');
    keeps(phone, 'Magnetic Case For iPhone 15 Pro Max Clear Shockproof Cover Support Wireless Charger');
    rejects('iPhone 15 Case, Clear Magnetic Shockproof Phone Case', 'For iPhone 13 Case Clear Magnetic Shockproof Phone Case');
    rejects('Case for iPad 10th Generation 10.9 Inch 2022, Slim Stand Cover with Pencil Holder', 'Original For Magsafe Stand Holder Phone Case For iPhone 14 15 16 17 Pro Max Clear Acrylic Cover');
    rejects('Bands Compatible with Apple Watch Band 45mm 44mm 49mm, Silicone Sport Strap', "5/6PCS Fashion Women's Quartz Watch Leather Band Analog Wrist Watches");
    keeps('Bands Compatible with Apple Watch Band 45mm 44mm 49mm, Silicone Sport Strap', 'Silicone Sport Strap For Apple Watch Band 49mm 46mm 45mm 44mm 42mm');

    rejects('Printer Ink Cartridges Replacement for HP 67XL Black Color Combo', 'Ink Garden 61XL Replacement HP 61 Ink Cartridge Deskjet 3530 2546 Printer');
    rejects('Replacement Filter for Shark Vacuum, HEPA Filters', 'Replacement Filters for Dyson V11 V15 SV14 Vacuum Cleaner Filter Washable Replacement HEPA');
    keeps('Replacement Battery for Dyson V8 Vacuum, 5000mAh', 'New For Dyson V8 21.6V 6800mAh Replacement Battery for Dyson V8 Absolute Vacuum Cleaner Battery');
    rejects('Floor Mats for Tesla Model Y 2024 2023, All Weather 3D', 'TPE Car Floor Mats For New Tesla Model Y Standard 2025 2026 2027 All Weather');
    keeps('Floor Mats for Tesla Model Y 2024 2023, All Weather 3D', 'All Weather Floor Mats For Tesla Model Y 2020-2024 3D TPE Mats');
    rejects('Car Floor Mats All Weather Heavy Duty Rubber Universal Fit', 'Car Floor Mat Set Heavy Duty All-Weather Design For Bmw Logo');
    rejects('Wireless Charger 3 in 1 Charging Station for iPhone, Watch and AirPods', 'Desktop 3-in-1 Wireless Charger Station For Samsung S26 S25 Galaxy Watch 8 7 Fast Charging');
    keeps('Seat Covers for Ford F-150 2015-2023, Leather', 'Leather Car Seat Covers For Ford F150 2018 2019 2020 2021 2022');
    keeps(phone, 'Magnetic Clear Phone Case For IPhone15ProMax 14Pro 13 Shockproof Cover');
    // Named only as an example of what it works with.
    keeps('Ergonomic Mouse Wireless Vertical, Compatible with MacBook', 'Vertical Wireless USB Mouse Ergonomic Rechargeable For Computer Laptop');
});

test('no result for food, medicine, books and games, but one for the things around them', () => {
    const shows = (title: string) => mayHaveResult(parseTitle(title));
    for (const title of ['Vitamin D3 5000 IU Softgels, 360 Count', 'Ibuprofen Tablets 200 mg, Pain Reliever', 'Protein Bars Variety Pack, 20g Protein', 'Organic Whole Bean Coffee, Medium Roast, 2 lb Bag',
        'Dog Food Dry Chicken and Rice Recipe, 30 lb Bag', 'Laundry Detergent Pods, Free & Clear', 'Diapers Size 4, 150 Count', 'Mineral Sunscreen SPF 50', 'The Legend of Zelda: Tears of the Kingdom - Nintendo Switch',
        'Mario Kart World (Nintendo Switch 2)', 'EA Sports FC 26 - PlayStation 5', 'Inception [Blu-ray]']) {
        assert.equal(shows(title), false, title);
    }
    for (const title of ['Portable Air Conditioner 8000 BTU', 'Dog Food Storage Container 30 lb', 'Automatic Cat Litter Box Self Cleaning', 'Cat Litter Mat', 'Electric Coffee Bean Grinder', 'Paper Towel Holder', 'Diaper Bag Backpack',
        'Shampoo Dispenser for Shower', 'Pill Organizer 7 Day, Vitamin Holder', 'Protein Shaker Bottle', 'Dog Treat Dispensing Toy', 'Heating Pad for Back Pain Relief', 'Vitamin C Shower Head Filter', 'Carrying Case for Nintendo Switch OLED',
        'Gaming Headset for PS5 PS4 PC Xbox One, Noise Cancelling', 'Portable DVD Player 10 inch', 'Blackout Curtains, Chocolate Brown', 'Makeup Brush Set Foundation Powder Concealer Brushes']) {
        assert.equal(shows(title), true, title);
    }
    assert.equal(isBook('0735211299'), true);
    assert.equal(isBook('B07CR1GPBQ'), false);
});

test('a name that any product of the kind could have is not enough', () => {
    rejects('Acrylic Paint Set 24 Colors 2oz Bottles with 6 Brushes, Craft Paint', 'Shuttle Art Washable Finger Paint Set, 15 Colors 2 Fl oz Bottles, Toddler Paint for Kids Ages 1-3');
    rejects('Bird Feeder with Camera, Smart Bird House AI Recognition, Solar Powered 2K', 'Solar Powered Bird Feeder Iron House Shaped Hanging Outdoor Yard Automatic Bird Food Dispenser');
    rejects('925 Sterling Silver Necklace Heart Pendant Birthday Gifts for Women', 'MULA Charms 925 Sterling Silver Rose Heart Openable Charm Bead Pendant Fit Original Bracelet Necklace Women');
});
