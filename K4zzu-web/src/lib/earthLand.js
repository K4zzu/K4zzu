// Máscara de tierra de la Tierra: 180 x 90 celdas de 2°, en proyección equirrectangular (la fila 0 es
// el polo norte, la columna 0 es 180° O). Un bit por celda, 1 = tierra.
// Generada a partir de Natural Earth (1:110m land, dominio público, naturalearthdata.com).
const COLS = 180;
const ROWS = 90;
const DATA = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOh/gP8HAAAAAAAAAAAAAAAAAAAAAAD8/////w8AIAAEAAAHAAAAAAAAAABArP/9//8PAPACAAAA4AMAAAAAAAAA4AjNh////wAABgAACADgAwAAAAAAAABwUR8A/v8PAAAAABwA/n8AOAAAAAAA8LfvB8D/fwAAAAAwIPz//wMDAADAAwD70/4H/P8HAAAcAAP//////z8AgP///z+78YD/PwAA/B+Q/////////7/w/////x9++B8AAOD/9///////////zv////+/6QE/gAcA3+///////////w/x/////xgc4AEAAP7+////////////gP////8HeAAcAADw5////////////ADgBf//f4AvAAAAAH78/////////0QAACyA//8/+AcAAIDB4/////////8ADwAAAPD//9//AQAAHFT/////////A3AAAAAA/P///T8AAGD3//////////8DAwAAAMD/////AwAA8P//////////PwAAAAAA8P///2UAAAD///////////8CAAAAAAD///8/AAAA4P//////////JwAAAAAA8P///wcAAAD+/uH7/////z8AAAAAAAD///8HAAAA/NkPPP//////MQAAAAAA8P//PwAAAOBH//7n/////wcBAAAAAAD///8BAAAAPgT7f/7///8xEAAAAAAA4P//DwAAAMB5IP//////f8YBAAAAAAD8//8AAAAA+AcA//////8jDwAAAAAAgP//AwAAAMD/Afj/////fxgAAAAAAADw/z8AAAAA/n////////8HAAAAAAAAAPwDAwAAAOD////7////fwAAAAAAAACgPyAAAACA//9/f/7///8DAAAAAAAAAPQBAAAAAPz///8v////PwAAAAAAAAAAHiAAAADA/////g////8EAAAAAAAAAOAjCAAAAPz//9//4D//AAAAAAAAAAAAPAMOAADA/////Qf84BcAAAAAAAAAAAA/AAAAAPz//78fwAf+QAAAAAAAAAAAAA8AAADg////+wA4gB8EAAAAAAAAAADgAAAAAP7///8BgAP4gQAAAAAAAAAAAAgbAADA////7wAwgAwAAAAAAAAAAAAA+w8AAPj///8HAAUIAAEAAAAAAAAAAID/AQAA////fwBAAAERAAAAAAAAAAAA+P8AAODj//8DAAA0OAAAAAAAAAAAAID/HwAAAPj/HwAAgMIBAAAAAAAAAAAA/P8BAADA//8AAAA43wQAAAAAAAAAAMD/fwAAAPz/BwAAAOMFAQAAAAAAAAAA/P8/AACA/z8AAABgbvABAAAAAAAAAOD//w8AAPD/AwAAAAQIfAIAAAAAAAAA/P//AQAA/z8AAACAA4APAAAAAAAAAMD//w8AAPD/AwAAAAACkEAAAAAAAAAA+P//AAAA/j8AAAAAAAAAAAAAAAAAAAD//wcAAPD/RwAAAACAIwAAAAAAAAAA8P9/AAAA/z8EAAAAAD8GAAAAAAAAAAD8/wcAAPD/cwAAAAD4fwCAAAAAAAAAgP8/AAAA/w8HAAAAgP8HAAAAAAAAAAD4/wMAAOD/MAAAAAD//wEBAAAAAAAAgP8fAAAA/g8DAAAA+P8fAAAAAAAAAAD8PwAAAOB/EAAAAID//wMAAAAAAAAAwP8DAAAA/gcAAAAA+P9/AAAAAAAAAAD8HwAAAMA/AAAAAID//wcAAAAAAAAAwP8BAAAA+AEAAAAA8P9/AAAAAAAAAAD8DwAAAIAPAAAAAAAf/gMAAAAAAAAAwH8AAAAAAAAAAAAAEIAfAAAAAAAAAAD+AwAAAAAAAAAAAAAA8AEgAAAAAAAA4A8AAAAAAAAAAAAAAAAAAAYAAAAAAAB+AAAAAAAAAAAAAAAAgAAwAAAAAAAA4AMAAAAAAAAAAAAAAAAIgAEAAAAAAAAeAAAAAAAAAAAAAAAAAAAMAAAAAAAA8AEAAAAAAAAAAAAAAAAAQAAAAAAAAAAPAAAAAAAAAAAAAAAAAAAAAAAAAAAA8BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAD8APj///8HAAAAAAAAAAA0AAAAAADA/f/h/////x8AAAAAAAAA4AcAAID/////z///////fwAAAAAAmEf8AADA//////////////8HAAD+/////wMAAP7/////////////HwCA//////8HAMD///////////////8AAPP/////BwAO////////////////HwAA/v//////ePz//////////////z8AAOD/////////////////////////P/D/9///////////////////////////////////////////////////////////////////////////////////////';

let cells = null;
const load = () => {
  const bytes = Uint8Array.from(atob(DATA), (ch) => ch.charCodeAt(0));
  cells = new Uint8Array(COLS * ROWS);
  for (let i = 0; i < cells.length; i++) cells[i] = (bytes[i >> 3] >> (i & 7)) & 1;
};
const cell = (c, r) => cells[(r < 0 ? 0 : r >= ROWS ? ROWS - 1 : r) * COLS + (((c % COLS) + COLS) % COLS)];

/**
 * Cuánta tierra hay en un punto, de 0 (mar) a 1 (tierra adentro), interpolando entre celdas para
 * que la costa no salga escalonada.
 * @param {number} lon longitud en radianes (este positivo)
 * @param {number} lat latitud en radianes (norte positivo)
 */
export function landAt(lon, lat) {
  if (!cells) load();
  const x = ((lon / (Math.PI * 2) + 0.5) * COLS) - 0.5;
  const y = ((0.5 - lat / Math.PI) * ROWS) - 0.5;
  const c = Math.floor(x), r = Math.floor(y), fx = x - c, fy = y - r;
  const top = cell(c, r) * (1 - fx) + cell(c + 1, r) * fx;
  const bottom = cell(c, r + 1) * (1 - fx) + cell(c + 1, r + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}
