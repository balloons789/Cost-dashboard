// Material categories for Sherwin-Williams line items.
// First matching rule wins, so order matters. Tuned on 890 lines from the 2026 statements.

export const CATEGORIES = [
  'Paint (gallons)', 'Primer', 'Stain and clear coat', 'Aerosol cans', 'Caulk, putty and filler',
  'Rollers and covers', 'Brushes', 'Tape and masking', 'Drop cloths and plastic', 'Sandpaper and abrasives',
  'Sprayer tips and supplies', 'Cleaners, solvents and rags', 'Tools and equipment', 'Safety, PPE and apparel', 'Other',
] as const;
export type Category = (typeof CATEGORIES)[number];

const RULES: [Category, RegExp][] = [
  ['Tools and equipment', /ULT\. 495|MINI RLR GRID|FRAME ONLY|4-SIDED HD|GRID\b|TRAY|PAIL|BUC\b|PLASTIC BUC|SWIVEL|ADJUSTABLE QUICK|SCRP|J-KNF|OLFA|SOFTGRIP|RUBBER HAND|STRAINER|RATIO CON|POLE SANDER|SCRAPER|BRUSH AND ROLLER SPI/],
  ['Safety, PPE and apparel', /RESP|NITRILE|GLOVE|KNEE|COVERAL|CVRALL|PANT\b|PAINTER.S PANT/],
  ['Sprayer tips and supplies', /RAC|TIP GUARD|LP517|SPRAY SOCK|QP |HI PRESS NIP|PACKGSAVER|FFLP|TIP\b/],
  ['Aerosol cans', /AER|AERO|SPRAY MATCH|SOLVENT EMPTY|^7890|^2754|^2732|^2728|FLAT BLACK|SATIN BLACK|MATTE BLACK/],
  ['Cleaners, solvents and rags', /THIN|ALCOHOL|SPRAY NINE|SUPERSTRIP|TACK CLOTH|WASHEDRECYC|K119|MINERAL|CLEANER/],
  ['Drop cloths and plastic', /ROSIN|PLST|PLAST|POLYFILM|CANVAS|DROP|STAYPUT|PLASTIC/],
  ['Primer', /PRMR|PRIMER|PROCRYL|PVA|HIBILD|HI-BILD|PATCH \+ PRIMER/],
  ['Stain and clear coat', /STAIN|STN|STANDARD|SHWD|LACQ|POLY (CRYS|INT)|HELMSMAN|WIPING|WIP STN|CONDITIONER|BLEACH|SPRDK|SYNTH SHEL|SHEL\b|UV PLUS|TINT OIL|LIME WASH|DCK|DECK|WOOD BLEACH/],
  ['Caulk, putty and filler', /PUTTY|PTY|SPACKL|CAULK|POWERHOUSE|1050QD|FINISHMAX|BUTYL|SHER-MAX|BIG STR|WOOD FILLER|EASY SAND|C50|102 NATURAL|CRAWFD|GLAZ|M1 LATEX|SIL ACRY|PATCH/],
  ['Tape and masking', /FROG|TAPE|MASK|FILM|PAPER|PPR|AMF|2090-|2093|2080|2020-|PG5|CONTR PACK/],
  ['Sandpaper and abrasives', /NSG|GRIT|SAND|SPONGE|DISC|CONTOUR|PROGRD|FC \d|FLEXEDGE|CP00\d|3M905/],
  ['Brushes', /BRUSH|SYNTOX|XL-DALE|XL-GLIDE|SPRIG|SWAN|DALE|GLIDE|ARTIST/],
  ['Rollers and covers', /ROLL|COVER|COVR|CVR|MARATHON|MRTHON|WD 3-PK|HIGH CAPACITY|ALTITUDE|MOHAIR|VELOUR|FLOCK|WOVEN|STRIPE|ONE COAT|MICROFIBER|FRAME|END CAP|WD 1\/2|WD\/XL|SIX PACK|MINI R|4X3\/8|14X3\/8|CS BLACKFOAM|CS LG DIAM|REVOLUTION|WIRE ROLLER|KWIK/],
  ['Paint (gallons)', /CASHMERE|EMERALD|EMRLD|PM \d|PROCL|MULTI ACRY|SPR |SPR$|PI MSA|DUR HOME|DUR |LATITUDE|FORTE|COLORTOGO|GLY SRS|ASE LTX|SHER-?CRYL|SUPERPAINT|DURATION|PROMAR|^PM/],
];

export function categorize(description: string): Category {
  const d = description.toUpperCase();
  for (const [c, rx] of RULES) if (rx.test(d)) return c;
  return 'Other';
}
