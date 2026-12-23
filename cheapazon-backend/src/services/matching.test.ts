import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTitle, scoreCandidate } from './matching';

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
