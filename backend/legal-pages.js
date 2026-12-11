// Public legal pages used by Meta App Settings and the FlowBot sign-in screen.
const wrap = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | FlowBot</title><meta name="description" content="${title} for FlowBot users.">
<link rel="canonical" href="https://flochatbot.com/${title === "Privacy Policy" ? "privacy-policy" : title === "Terms of Service" ? "terms-of-service" : "data-deletion"}">
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f8f5;color:#17301f;font:16px/1.7 system-ui,-apple-system,Segoe UI,sans-serif}
header,footer{background:#fff;border-bottom:1px solid #e2ede6;padding:18px max(20px,calc((100% - 900px)/2))}
header a{font-weight:800;color:#0b2818;text-decoration:none;font-size:20px}
main{max-width:900px;margin:40px auto;padding:36px;background:#fff;border:1px solid #e2ede6;border-radius:16px}
h1,h2{color:#0b2818;line-height:1.3}h1{margin-top:0}a{color:#0e7a4b}li{margin:8px 0}
footer{border-top:1px solid #e2ede6;border-bottom:0;text-align:center;color:#5b7466;font-size:13px}
@media(max-width:600px){main{margin:16px;padding:22px;border-radius:10px}}
</style></head><body><header><a href="/">FlowBot</a></header><main><h1>${title}</h1><p><strong>Effective date: 11 December 2026</strong></p>${body}</main>
<footer>© 2026 FlowBot · <a href="/privacy-policy">Privacy</a> · <a href="/terms-of-service">Terms</a> · <a href="/data-deletion">Data deletion</a></footer></body></html>`;

const pages = {
  "/privacy-policy": wrap("Privacy Policy", `
<p>FlowBot provides a web-based platform for creating, testing and managing automated conversation workflows. This policy explains information processed when you visit flochatbot.com, create an account, use the builder or connect third-party services.</p>
<h2>Information we collect</h2>
<ul>
<li><strong>Account details:</strong> name, email address, phone number and country calling code submitted at signup.</li>
<li><strong>Authentication data:</strong> password hashes, session tokens and session expiry information. Passwords are hashed before storage; plain-text passwords are not stored.</li>
<li><strong>Workspace content:</strong> bot names, flow structures, block settings, variables, integration configuration and content you add.</li>
<li><strong>Conversation and customer data:</strong> messages, contact details and other information received through a bot or saved in its inbox/data features. The business operating the bot is responsible for its customer data collection and use.</li>
<li><strong>Usage and technical data:</strong> feature usage, analytics, timestamps, device/time-zone information and technical logs needed to operate, secure and troubleshoot the service.</li>
<li><strong>Connected-service data:</strong> information needed for integrations you connect, such as WhatsApp provider or Shopify account identifiers, tokens and configuration.</li>
</ul>
<h2>How we use information</h2><p>We use information to create and authenticate accounts, operate and save bot workspaces, deliver requested integrations, display inbox and analytics features, provide support, troubleshoot errors, prevent abuse and maintain platform security.</p>
<h2>Third-party services</h2><p>When you connect a provider, information may be exchanged with that provider to perform the integration you requested. Providers process information under their own terms and privacy policies. FlowBot does not control their privacy practices.</p>
<h2>Storage and security</h2><p>FlowBot uses server-side databases and hosting infrastructure. We apply reasonable safeguards, including password hashing and authenticated sessions. No internet transmission or storage system can be guaranteed completely secure. Keep credentials and integration secrets confidential.</p>
<h2>Retention</h2><p>If you request account deletion from Settings, your account is deactivated immediately and your bots, flows and chat history become inaccessible. We keep the account and associated data during a 30-day recovery period. Logging in during that period restores the account and cancels the deletion request. After the recovery period, we permanently delete the account and associated data, except information we must retain for legal, security or fraud-prevention purposes.</p>
<h2>Your choices and deletion requests</h2><p>You can schedule account deletion in Settings inside FlowBot. The account is deactivated immediately and enters a 30-day recovery period; logging in again within that period restores the account and cancels deletion. After 30 days, account data, workspace flows and associated chat history are permanently deleted, subject to legally required retention. You may also email <a href="mailto:adityachin64@gmail.com">adityachin64@gmail.com</a> from your account email for help with a deletion request. For information collected by a bot you use, contact the business operating that bot. See <a href="/data-deletion">Data Deletion Instructions</a>.</p>
<h2>Children's privacy</h2><p>FlowBot is a business productivity service and is not designed for children to create accounts independently. Do not submit children's personal information unless authorized and applicable legal requirements are met.</p>
<h2>Changes and contact</h2><p>We may update this policy as the service changes. For privacy questions, contact <a href="mailto:adityachin64@gmail.com">adityachin64@gmail.com</a>.</p>
`),
  "/terms-of-service": wrap("Terms of Service", `
<p>These Terms govern access to and use of FlowBot at flochatbot.com. By creating an account or using the service, you agree to these Terms.</p>
<h2>The service</h2><p>FlowBot provides tools to design, test, manage and connect automated conversation workflows, including integrations with third-party messaging and commerce services. Features may change as the platform develops.</p>
<h2>Accounts</h2><p>Provide accurate account information, keep login credentials secure and promptly notify us if you believe your account has been accessed without permission. You are responsible for activity carried out through your account.</p>
<h2>Acceptable use</h2><p>Use FlowBot lawfully and in accordance with connected provider policies. Do not use the service to send unlawful, deceptive, unsolicited or abusive messages; violate privacy or intellectual-property rights; interfere with platform security; or attempt unauthorized access to accounts, systems or data.</p>
<h2>Your content and customer communications</h2><p>You retain responsibility for flows, messages, media, customer records and other content you create or process. You must have the rights and permissions needed to use that content and contact people through your bots. You are responsible for notices, consent and opt-outs required by law and provider policies.</p>
<h2>Third-party integrations</h2><p>Integrations such as WhatsApp messaging providers and Shopify rely on third-party services. Their availability, fees, rules and privacy practices are controlled by those providers. You are responsible for provider accounts, credentials, permissions, message charges and compliance with their terms.</p>
<h2>Plans, payments and availability</h2><p>Some features may require a paid plan. Applicable prices, usage limits and plan features are presented before purchase and may be updated prospectively. Third-party provider charges may be separate. We aim to keep FlowBot available but do not guarantee uninterrupted or error-free operation.</p>
<h2>Suspension and termination</h2><p>We may restrict or suspend access where reasonably necessary to protect the service, users or third parties, investigate suspected abuse, address security issues or comply with legal obligations. You may schedule account deletion from Settings. The account is deactivated immediately and may be restored by logging in within 30 days. After that recovery period, account data, created flows and associated chat history are permanently deleted, except information retained where legally required.</p>
<h2>Disclaimers and limitation</h2><p>To the extent permitted by law, FlowBot is provided on an 'as available' basis without warranties that every workflow, integration or third-party service will operate without interruption or error. You are responsible for testing your bot before enabling it for customers. Nothing in these Terms excludes rights or liabilities that cannot legally be excluded.</p>
<h2>Changes and contact</h2><p>We may update these Terms by publishing a revised version here. Questions may be sent to <a href="mailto:adityachin64@gmail.com">adityachin64@gmail.com</a>.</p>
`),
  "/data-deletion": wrap("Data Deletion Instructions", `
<p>You can schedule deletion directly from your FlowBot account:</p>
<ol><li>Open FlowBot and select <strong>Settings</strong> beside Log out.</li><li>Under <strong>Delete account</strong>, review the information and type <strong>DELETE</strong> to confirm.</li><li>Your account is deactivated immediately. Your bots, flows and chat history become inaccessible to you while deletion is pending.</li><li>You have <strong>30 days</strong> to recover the account: simply log in again with your existing credentials. This restores the account and cancels the deletion request.</li><li>After 30 days, the account and associated flows, chats and personal data are permanently deleted, except information that must be retained for legal, security or fraud-prevention purposes.</li></ol>
<p>If you cannot access your account or need help with a request, email <a href="mailto:adityachin64@gmail.com?subject=FlowBot%20data%20deletion%20request">adityachin64@gmail.com</a> from your registered email address. We may verify account ownership before processing the request.</p>
<h2>Information in bots operated by other businesses</h2><p>If you interacted with a WhatsApp bot built by a FlowBot customer, that business is responsible for customer information it collected. Contact that business directly to request deletion of those records.</p>
<h2>Meta / Facebook app data</h2><p>For deletion of information associated with a Meta or Facebook connection to FlowBot, include that detail in your email. We will use the verified request to identify and review the relevant connection data and associated account information.</p>
<p>Read the <a href="/privacy-policy">FlowBot Privacy Policy</a> for more information.</p>
`)
};

module.exports = pages;
