"use strict";

// The AI Employee block types, and which of them is the upgraded one.
//
// ai_employee_pro inherits everything an AI Employee already does — same model, same
// PDF knowledge, same memory, same booking tool — and adds the owner-in-the-loop
// learning and scheduler follow-ups on top. Those additions are deliberately kept to
// this type alone: a flow already running on an AI Employee block keeps behaving
// exactly as it did, and nobody's customers start receiving new messages because the
// product gained a feature. Opting in means dropping the Pro block on the canvas.

const AI_EMPLOYEE_TYPES = ["ai_employee", "ai_employee_sarvam", "ai_employee_pro", "ai_sales_employee"];
const PRO_EMPLOYEE_TYPE = "ai_employee_pro";
const SALES_EMPLOYEE_TYPE = "ai_sales_employee";
// Blocks that opted into the owner loop, the reminders and the customer recall. Sales
// is Pro with a selling layer on top, so it carries the same machinery — and the same
// deliberate exclusion of the two original blocks.
const OWNER_LOOP_TYPES = [PRO_EMPLOYEE_TYPE, SALES_EMPLOYEE_TYPE];

const isAiEmployee = (type) => AI_EMPLOYEE_TYPES.includes(String(type || ""));
const isProEmployee = (type) => OWNER_LOOP_TYPES.includes(String(type || ""));
const isSalesEmployee = (type) => String(type || "") === SALES_EMPLOYEE_TYPE;

/** The nodes on a flow that run the owner loop and the reminders. */
const proEmployeeNodes = (flow) => (flow?.nodes || []).filter((node) => isProEmployee(node?.type));

module.exports = { AI_EMPLOYEE_TYPES, PRO_EMPLOYEE_TYPE, SALES_EMPLOYEE_TYPE, OWNER_LOOP_TYPES, isAiEmployee, isProEmployee, isSalesEmployee, proEmployeeNodes };
