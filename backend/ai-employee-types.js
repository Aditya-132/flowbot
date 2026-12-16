"use strict";

// The AI Employee block types, and which of them is the upgraded one.
//
// ai_employee_pro inherits everything an AI Employee already does — same model, same
// PDF knowledge, same memory, same booking tool — and adds the owner-in-the-loop
// learning and scheduler follow-ups on top. Those additions are deliberately kept to
// this type alone: a flow already running on an AI Employee block keeps behaving
// exactly as it did, and nobody's customers start receiving new messages because the
// product gained a feature. Opting in means dropping the Pro block on the canvas.

const AI_EMPLOYEE_TYPES = ["ai_employee", "ai_employee_sarvam", "ai_employee_pro"];
const PRO_EMPLOYEE_TYPE = "ai_employee_pro";

const isAiEmployee = (type) => AI_EMPLOYEE_TYPES.includes(String(type || ""));
const isProEmployee = (type) => String(type || "") === PRO_EMPLOYEE_TYPE;

/** The Pro nodes on a flow — the only ones the owner loop and reminders act on. */
const proEmployeeNodes = (flow) => (flow?.nodes || []).filter((node) => isProEmployee(node?.type));

module.exports = { AI_EMPLOYEE_TYPES, PRO_EMPLOYEE_TYPE, isAiEmployee, isProEmployee, proEmployeeNodes };
