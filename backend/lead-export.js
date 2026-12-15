// Build an Excel workbook for all saved leads in a campaign.
const { buildZip } = require("./zip");

const COLUMNS = [
  ["Company name", "businessName"],
  ["Country", "country"],
  ["Website", "website"],
  ["Company public email", "email"],
  ["Company public phone", "phone"],
  ["Decision maker name", "decisionMakerName"],
  ["Decision maker designation", "decisionMakerTitle"],
  ["Decision maker public email", "decisionMakerEmail"],
  ["Decision maker public phone", "decisionMakerPhone"],
  ["Decision maker source URL", "decisionMakerSourceUrl"],
  ["Decision maker evidence", "decisionMakerEvidence"],
  ["Company source name", "sourceName"],
  ["Company source URL", "sourceUrl"],
  ["Address evidence", "addressEvidence"],
  ["Social profiles", "socialProfiles"],
  ["Research evidence", "evidence"],
  ["Lead score", "score"],
  ["Created at", "createdAt"],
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
function buildLeadWorkbook(inputRows) {
  const rows = (Array.isArray(inputRows) ? inputRows : []).slice(0, 5000);
  const matrix = [COLUMNS.map(([label]) => label), ...rows.map(row => COLUMNS.map(([, key]) => {
    const value = row?.[key];
    return (typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "")).slice(0, 4000);
  }))];
  const sheetRows = matrix.map((cells, rowIndex) => {
    const rowNum = rowIndex + 1;
    return '<row r="' + rowNum + '">' + cells.map((value, colIndex) =>
      '<c r="' + columnName(colIndex + 1) + rowNum + '" t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>'
    ).join("") + '</row>';
  }).join("");
  const lastCell = columnName(COLUMNS.length) + Math.max(1, matrix.length);
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="18"/><cols>' +
    '<col min="1" max="1" width="34" customWidth="1"/><col min="2" max="2" width="16" customWidth="1"/>' +
    '<col min="3" max="5" width="34" customWidth="1"/><col min="6" max="7" width="28" customWidth="1"/>' +
    '<col min="8" max="11" width="48" customWidth="1"/><col min="12" max="14" width="54" customWidth="1"/>' +
    '<col min="15" max="16" width="18" customWidth="1"/>' +
    '</cols><sheetData>' + sheetRows + '</sheetData><autoFilter ref="A1:' + lastCell + '"/></worksheet>';
  const files = [
    { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>' },
    { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Campaign Leads" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: "xl/worksheets/sheet1.xml", data: sheet },
  ];
  return { buffer: buildZip(files), rowCount: rows.length };
}
module.exports = { buildLeadWorkbook };
