/**
 * The words on the public pages (QR codes, report tracking), kept in one place
 * so they can be translated later.
 */
export const PUBLIC_COPY = {
  inactiveCode: {
    title: 'This code is no longer active.',
    body: 'Please contact your property manager.',
  },
  inactiveLink: {
    title: 'This link is no longer active.',
    body: 'Please contact your property manager.',
  },
  loadError: {
    title: 'We could not load this page.',
    body: 'Check your connection and try again.',
    retry: 'Try again',
  },
  apply: {
    eyebrow: 'Apply to rent',
    waitingListEyebrow: 'Join the waiting list',
    intro:
      'Send your details to the property manager. This is an application, not a confirmed tenancy, and nothing is paid through this form.',
    waitingListIntro:
      'Every unit here is let at the moment. Join the waiting list and the property manager can contact you when one comes free. This is not a confirmed tenancy, and nothing is paid through this form.',
  },
  report: {
    eyebrow: 'Report a problem',
    intro: 'Tell the property manager about a repair or a concern. You will get a reference so you can check on progress.',
    emergencyTitle: 'In an emergency',
    emergencyBody:
      'For fire, a gas leak, flooding or danger to anyone, contact the emergency services and your property manager directly. This form is not watched around the clock.',
  },
  formSoon: 'This form opens here shortly.',
  tracking: {
    eyebrow: 'Report status',
    reference: 'Reference',
    category: 'Category',
    updated: 'Last update',
    steps: { open: 'Received', in_progress: 'In progress', resolved: 'Resolved' },
    help: 'Keep this link to check on your report. The property manager updates the status as work goes ahead.',
  },
  footer: 'Powered by Assetta, property management software.',
  privacy: 'Privacy',
} as const;
