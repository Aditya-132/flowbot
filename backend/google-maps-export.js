// Build a real .xlsx workbook without adding a runtime dependency.
// Google Maps observations are exported as a workbook artifact; individual rows
// are never inserted into global_leads or any structured lead table.
const { buildZip } = require("./zip");

const COLUMNS = [
  ["Business Name", "name"],
  ["Category", "category"],
  ["Public Phone", "phone"],
  ["Public Email", "email"],
  ["Website", "website"],
  ["Address", "address"],
  ["Online Ordering / Delivery", "delivery"],
  ["Opening Date", "openingDate"],
  ["Source URL", "sourceUrl"],
  ["Evidence", "evidence"],
  ["Collected At", "collectedAt"],
];

function xml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function columnName(n) {
  let out = "";
  while (n > 0) { const r = (n - 1) % 26; out = String.fromCharCode(65 + r) + out; n = Math.floor((n - 1) / 26); }
  return out;
}
function safeCell(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value).slice(0, 4000);
  return JSON.stringify(value).slice(0, 4000);
}
function buildGoogleMapsWorkbook(inputRows) {
  const rows = (Array.isArray(inputRows) ? inputRows : []).slice(0, 5000);
  const matrix = [COLUMNS.map(([label]) => label), ...rows.map(row => COLUMNS.map(([, key]) => safeCell(row?.[key])))];
  const sheetRows = matrix.map((cells, rowIndex) => {
    const rowNum = rowIndex + 1;
    const rendered = cells.map((value, colIndex) => {
      const ref = columnName(colIndex + 1) + rowNum;
      return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
    }).join("");
    return '<row r="' + rowNum + '">' + rendered + '</row>';
  }).join("");
  const lastCell = columnName(COLUMNS.length) + Math.max(1, matrix.length);
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="18"/><cols>' +
    '<col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="22" customWidth="1"/>' +
    '<col min="3" max="4" width="25" customWidth="1"/><col min="5" max="5" width="32" customWidth="1"/>' +
    '<col min="6" max="6" width="42" customWidth="1"/><col min="7" max="8" width="30" customWidth="1"/>' +
    '<col min="9" max="9" width="48" customWidth="1"/><col min="10" max="11" width="55" customWidth="1"/>' +
    '</cols><sheetData>' + sheetRows + '</sheetData><autoFilter ref="A1:' + lastCell + '"/></worksheet>';
  const files = [
    { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>' },
    { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>' },
    { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Google Maps Leads" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>' },
    { name: "xl/worksheets/sheet1.xml", data: sheet },
  ];
  return { buffer: buildZip(files), rowCount: rows.length };
}
module.exports = { buildGoogleMapsWorkbook };
