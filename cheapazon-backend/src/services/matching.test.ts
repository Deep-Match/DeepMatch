import test from 'node:test';
import assert from 'node:assert/strict';
import { isTrustedStore, mayHaveResult, normalizeTitle, parseTitle, readSpecs, scoreCandidate } from './matching';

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
