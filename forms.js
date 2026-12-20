'use strict';
// ======================================================================
// Tap-to-choose lists. Edit these to change the options shown in the app.
// Every list also has an "Other" box for anything not listed.
// ======================================================================
const OPTIONS = {
  resp: ['Next day', '2 / 3 days', '3 days +'],
  access: ['Steps', 'Ladders', 'Podium', 'Scaffold tower', 'Scissor lift', 'MEWP / cherry picker', 'None'],
  yesNoNA: ['Yes', 'No', 'N/A'],
  hours: ['M-F 8-5', 'Evenings', 'Weekends', 'Out of hours'],
  colour: ['Black RAL 9005', 'Traffic white RAL 9016', 'Pure white RAL 9010', 'Anthracite grey RAL 7016',
    'Light grey RAL 7035', 'Silver RAL 9006', 'Brown RAL 8014', 'Green RAL 6005', 'Blue RAL 5010', 'Galvanised / mill finish'],
  extColour: ['Traffic white RAL 9016', 'Anthracite grey RAL 7016', 'Black RAL 9005', 'Light grey RAL 7035',
    'Silver RAL 9006', 'Brown RAL 8014', 'Green RAL 6005', 'Blue RAL 5010', 'Golden oak effect', 'Rosewood effect'],
  canopy: ['Canopy', 'Fascia', 'Motor cover', 'None'],
  fixing: ['Brick', 'Block', 'Concrete', 'Steel', 'Timber', 'Cladding', 'Stone'],
  drive: ['Tube motor', 'Direct drive', 'N/A'],
  handing: ['Left', 'Right', 'N/A'],
  phase: ['1ph', '3ph', 'N/A'],
  power: ['CDL', 'Client', 'N/A'],
  operation: ['Manual', 'Electric', 'Electric + remote', 'Electric + key switch'],
  fire: ['N/A', '1 hour', '2 hours', '4 hours'],
  vision: ['N/A', 'Vision panels', 'Frames'],
  track: ['Standard lift', 'Low headroom', 'High lift', 'Vertical lift', 'Roof pitch'],
  pitch: ['Level', 'Follow roof pitch', 'N/A'],
  panel: ['Micro rib', 'Large rib', 'Flush / smooth', 'Cassette', 'Stucco', 'Woodgrain'],
  manualElectric: ['Manual', 'Electric'],
  coating: ['Galvanised', 'Plastisol', 'Powder coated', 'Painted'],
  supply: ['1ph', '3ph', 'None'],
  // Aluminium hinge door
  leafs: ['Single door-set', 'Double door-set', 'Leaf & a half door-set'],
  panelPos: ['Top panel', 'Side panel', 'Both', 'None'],
  panelType: ['Glazed', 'Solid', 'Not sure'],
  glazing: ['Single glazed', 'Double glazed'],
  location: ['Internal', 'External'],
  hingeType: ['Personnel door', 'Emergency exit', 'Not sure'],
  hingeHanding: ['LH opening in', 'RH opening in', 'LH opening out', 'RH opening out'],
  security: ['SBD', 'PAS 24', 'SR2', 'SR3', 'SR4', 'LPS 1673', 'N/A'],
  hingeFire: ['FD30', 'FD60', 'FD90', 'FD120', 'N/A'],
  louvre: ['Bottom of door', 'Top of door', 'Top & bottom', 'Maximum size for door'],
  visionPanel: ['Single glazed', 'Double glazed', 'Squared', 'Round', 'Maximum size for door'],
};

// Fields every form shares at the top of the page.
const JOB_FIELDS = [
  ['client', 'Client', 'text'],
  ['contact', 'Contact', 'text'],
  ['reference', 'Reference', 'text'],
  ['site', 'Site address', 'text', null, true],
  ['completedBy', 'Survey completed by', 'text'],
  ['date', 'Date', 'date'],
  ['resp', 'Response required', 'choice', 'resp'],
];
const NOTE_FIELDS = [
  ['notes.0', 'Note 1', 'text', null, true],
  ['notes.1', 'Note 2', 'text', null, true],
  ['notes.2', 'Note 3', 'text', null, true],
];
const labourFields = accessLabel => [
  ['engineers', 'No. of engineers', 'number'],
  ['siteHours', 'Est. site hours', 'number'],
  ['travelHours', 'Est. total travel hours', 'number'],
  ['maxHeight', 'Max working height', 'text'],
  ['access', accessLabel, 'choice', 'access', true],
  ['hours', 'Hours of work', 'choice', 'hours', true],
  ['delCharges', 'Delivery charges apply', 'choice', 'yesNoNA'],
  ['induction', 'Induction needed', 'choice', 'yesNoNA'],
  ['addSurvey', 'Additional survey visit required', 'choice', 'yesNoNA'],
];
// Keys carried over when a survey is copied into a different form.
const SHARED_KEYS = ['client', 'contact', 'reference', 'site', 'completedBy', 'resp', 'works', 'notes',
  'engineers', 'siteHours', 'travelHours', 'maxHeight', 'access', 'hours', 'delCharges', 'induction', 'addSurvey'];

// Diagrams: drawn the same way on screen (SVG) and in the PDF.
// lines: [x1, y1, x2, y2, style] where style is 'heavy', 'thin' or 'dash'.
// tags: [text, x, y, w, h, vertical?]
const DIAGRAMS = {
  roller: { w: 270, h: 125,
    lines: [[57, 116, 57, 22, 'heavy'], [57, 22, 213, 22, 'heavy'], [213, 22, 213, 116, 'heavy'], [10, 116, 260, 116, 'thin'],
      [37, 22, 37, 116, 'dash'], [233, 22, 233, 116, 'dash'], [10, 2, 233, 2, 'dash'], [57, 2, 57, 22, 'dash'],
      [37, 60, 57, 60, 'dash'], [213, 60, 233, 60, 'dash'], [57, 108, 213, 108, 'dash'], [165, 22, 165, 116, 'dash']],
    tags: [['B', 66, 0, 14, 11], ['A', 9, 55, 14, 11], ['C', 238, 55, 14, 11], ['SOW', 116, 102, 26, 11], ['SOH', 158, 48, 14, 30, true]] },
  sectional: { w: 290, h: 125,
    lines: [[45, 5, 220, 5, 'dash'], [102, 0, 102, 40, 'dash'], [190, 5, 190, 40, 'dash'],
      [65, 125, 65, 40, 'heavy'], [65, 40, 230, 40, 'heavy'], [230, 40, 230, 125, 'heavy'], [5, 125, 285, 125, 'thin'],
      [10, 85, 65, 85, 'dash'], [230, 85, 285, 85, 'dash'], [65, 108, 230, 108, 'dash'], [215, 40, 215, 125, 'dash']],
    tags: [['B', 95, 18, 14, 11], ['CLS', 176, 18, 26, 11], ['A', 27, 79, 14, 11], ['D', 250, 79, 14, 11],
      ['SOW', 133, 102, 26, 11], ['SOH', 208, 66, 14, 28, true]] },
  topend: { w: 330, h: 135,
    lines: [[0, 40, 45, 40, 'dash'], [45, 30, 45, 135, 'heavy'], [45, 12, 80, 12, 'dash'], [80, 12, 80, 45, 'heavy'],
      [80, 35, 105, 35, 'heavy'], [80, 45, 105, 45, 'heavy'], [80, 25, 240, 25, 'dash'],
      [240, 12, 275, 12, 'dash'], [240, 12, 240, 45, 'heavy'], [215, 35, 240, 35, 'heavy'], [215, 45, 240, 45, 'heavy'],
      [275, 30, 275, 135, 'heavy'], [275, 40, 320, 40, 'dash'], [45, 120, 275, 120, 'dash']],
    tags: [['A', 14, 33, 14, 11], ['B', 55, 2, 14, 11], ['C', 153, 17, 14, 11], ['D', 250, 2, 14, 11],
      ['E', 290, 33, 14, 11], ['F', 153, 113, 14, 11]] },
  // Structural opening with a door-set in it, leaf slightly open. W and H are the structural opening.
  hinge: { w: 200, h: 150,
    lines: [[30, 146, 30, 12, 'heavy'], [30, 12, 170, 12, 'heavy'], [170, 12, 170, 146, 'heavy'], [5, 146, 195, 146, 'thin'],
      [62, 146, 62, 36, 'thin'], [62, 36, 138, 36, 'thin'], [138, 36, 138, 146, 'thin'], [124, 40, 124, 146, 'thin'],
      [124, 40, 138, 36, 'thin'],
      [30, 80, 170, 80, 'dash'], [48, 12, 48, 146, 'dash']],
    tags: [['W', 93, 74, 14, 11], ['H', 41, 95, 14, 11]] },
};

// Each form: what it's called, what its PDF says, and the sections below the parts list.
// spec.left: [key, PDF label, options list or null, unit]
// spec.right: [row, key, PDF label, options list or null, rows tall (1 or 2)]
const FORMS = {
  roller: {
    name: 'Roller shutter', short: 'Roller', pdfTitle: 'NEW ROLLER SHUTTER DOOR FORM', parts: 13, access: 'Access equipment required',
    diagram: 'roller', meas: [['sow', 'SOW'], ['soh', 'SOH'], ['maxA', 'Max A'], ['maxB', 'Max B'], ['maxC', 'Max C']],
    spec: {
      left: [['colour', 'Finished Colour of Door', 'colour'], ['canopy', 'Canopy / Fascia / Motor C', 'canopy'],
        ['fixing', 'Fixing Material', 'fixing'], ['drive', 'Tube or Direct Drive Motor', 'drive'],
        ['handMotor', "Req'd Handing of Motor", 'handing'], ['handControls', "Req'd Handing of Controls", 'handing'],
        ['phase', '1ph or 3ph configuration', 'phase'], ['power', 'CDL or Client for Power', 'power']],
      right: [[0, 'operation', 'Detail of Operation', 'operation', 2], [2, 'fire', 'Fire Rating', 'fire', 1],
        [3, 'vision', 'Vision panels / Frames', 'vision', 1], [4, 'steelwork', 'Additional Steelwork', null, 2],
        [6, 'doorParts', 'Additional Door Parts', null, 2]],
    } },
  sectional: {
    name: 'Sectional overhead', short: 'Sectional', pdfTitle: 'NEW SECTIONAL OVERHEAD DOOR FORM', parts: 10, access: 'Access equipment required',
    diagram: 'sectional', meas: [['sow', 'SOW'], ['soh', 'SOH'], ['maxA', 'Max A'], ['maxB', 'Max B'], ['cls', 'CLS'], ['maxD', 'Max D']],
    spec: {
      left: [['track', 'Track Configuration', 'track'], ['pitch', 'Pitch of Top Tracks', 'pitch'],
        ['panel', 'Panel Surface Style', 'panel'], ['manualElectric', 'Manual or Electric Op.', 'manualElectric'],
        ['handMotor', "Req'd Handing of Motor", 'handing'], ['handControls', "Req'd Handing of Controls", 'handing'],
        ['phase', '1ph or 3ph configuration', 'phase'], ['power', 'CDL or Client for Power', 'power']],
      right: [[0, 'operation', 'Detail of Operation', 'operation', 2], [2, 'extColour', 'Ext. Colour / Effect', 'extColour', 1],
        [3, 'vision', 'Vision panels / Frames', 'vision', 1], [4, 'steelwork', 'Additional Steelwork', null, 2],
        [6, 'doorParts', 'Additional Door Parts', null, 2]],
    } },
  topend: {
    name: 'Top end conversion', short: 'Top end', pdfTitle: 'TOP END BARREL CONVERSION FORM', parts: 10, access: 'Access equipment required',
    diagram: 'topend', meas: [['mA', 'A'], ['mB', 'B'], ['mC', 'C'], ['mD', 'D'], ['mE', 'E'], ['mF', 'F']],
    spec: {
      left: [['clearHeight', 'Clear Opening Height', null, 'mm'], ['fflEndplate', 'FFL to Top of Endplate', null, 'mm'],
        ['lathGauge', 'Existing Lath Gauge', null, 'swg'], ['lathCoating', 'Existing Lath Coating', 'coating'],
        ['handMotor', "Req'd Handing of Motor", 'handing'], ['endplateSize', 'Existing Endplate Size', null, 'mm'],
        ['supply', 'Existing Power Supply', 'supply'], ['power', 'CDL or Client for Power', 'power']],
      right: [[0, 'existingControls', 'Existing Controls', null, 2], [2, 'addControls', 'Additional Controls', null, 2],
        [4, 'steelwork', 'Additional Steelwork', null, 2], [6, 'doorParts', 'Additional Door Parts', null, 2]],
    } },
  general: {
    name: 'General survey', short: 'General', pdfTitle: 'SURVEY / SKETCH / QUOTE FORM', parts: 13, access: 'Access required',
    questions: [['investigated', 'Explain items / issues investigated.'], ['rootCause', 'What is the root cause of the problem?'],
      ['planned', 'Is this a planned maintenance remedial repair?']],
    sketch: true,
  },
  // Laid out like the aluminium hinge door site survey sheet. It has its own sections instead of
  // labour and parts. Field: [key, label, type, options list, wide, unit]; 'multi' lets several be ticked.
  hinge: {
    name: 'Aluminium hinge door', short: 'Hinge', pdfTitle: 'ALUMINIUM HINGE DOOR SURVEY FORM',
    diagram: 'hinge', meas: [['structW', 'Structural width'], ['structH', 'Structural height']],
    sections: [
      ['Delivery details', [['delAddress', 'Delivery address', 'text', null, true], ['delPostcode', 'Delivery postcode', 'text'],
        ['company', 'Company name', 'text'], ['phone', 'Phone number', 'tel']]],
      ['Door requirements', [['leafs', 'Door leafs', 'choice', 'leafs', true],
        ['panelPos', 'Top & side panels', 'choice', 'panelPos', true], ['panelType', 'Panel type', 'choice', 'panelType'],
        ['panelW', 'Panel width', 'number', null, false, 'mm'], ['panelH', 'Panel height', 'number', null, false, 'mm'],
        ['panelGlazing', 'If glazed', 'choice', 'glazing'],
        ['location', 'Door location', 'choice', 'location'], ['doorType', 'Door type', 'choice', 'hingeType', true],
        ['ral', 'RAL colour', 'choice', 'colour', true], ['handing', 'Door handing', 'choice', 'hingeHanding', true],
        ['comments', 'Additional comments, e.g. specific hardware', 'textarea', null, true]]],
      ['Structural opening', 'diagram', [['substrate', 'Substrate material', 'choice', 'fixing', true]]],
      ['Optional extras', [['security', 'Security rating', 'multi', 'security', true],
        ['acoustic', 'Acoustic rating', 'number', null, false, 'dB'], ['uValue', 'U-value rating', 'number', null, false, 'W/m²K'],
        ['fireRating', 'Fire rating', 'choice', 'hingeFire', true],
        ['louvre', 'Louvre panels', 'multi', 'louvre', true],
        ['louvreW', 'Louvre width', 'number', null, false, 'mm'], ['louvreH', 'Louvre height', 'number', null, false, 'mm'],
        ['vision', 'Vision panels', 'multi', 'visionPanel', true],
        ['visionW', 'Vision panel width', 'number', null, false, 'mm'], ['visionH', 'Vision panel height', 'number', null, false, 'mm']]],
    ],
  },
};
const FORM_ORDER = ['roller', 'sectional', 'topend', 'general', 'hinge'];
const formOf = s => FORMS[s?.form] ? s.form : 'roller';
