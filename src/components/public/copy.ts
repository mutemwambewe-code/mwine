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
  applyForm: {
    name: 'Full name',
    phone: 'Phone number',
    phoneHint: 'The property manager will use this to contact you.',
    country: 'Country code',
    email: 'Email (optional)',
    desiredUnit: 'What are you looking for? (optional)',
    desiredUnitPlaceholder: 'For example, a 2-bedroom flat',
    moveInDate: 'When would you like to move in?',
    occupants: 'How many people will live there?',
    message: 'Anything else they should know? (optional)',
    fallbackController: 'the property manager',
    consent: (controller: string) =>
      `I agree that ${controller} can use these details to consider my application, and that Assetta stores them on their behalf on servers outside Zambia.`,
    adult: 'I am 18 or older.',
    privacyLink: 'How your details are used',
    submit: 'Send application',
    submitWaitingList: 'Join the waiting list',
    sending: 'Sending…',
    botCheck: 'Checking you are a person…',
    errors: {
      invalid: 'Please check the highlighted answers.',
      'check-failed': 'We could not confirm you are a person. Please try again.',
      'rate-limited': 'Too many applications have come from this connection. Please try again later.',
      unavailable: 'Applications cannot be sent right now. Please try again later.',
      'too-large': 'Your message is too long. Please shorten it and try again.',
      failed: 'Your application was not sent. Check your connection and try again. What you typed is still here.',
    },
    unavailable: 'Applications cannot be sent from this page right now. Please try again later.',
    success: {
      title: 'Application sent',
      body: (controller: string) =>
        `${controller.charAt(0).toUpperCase()}${controller.slice(1)} will contact you if a place is available. This is an application, not a confirmed tenancy, and nothing is paid through this form.`,
      waitingListBody: (controller: string) =>
        `You are on the waiting list. ${controller.charAt(0).toUpperCase()}${controller.slice(1)} can contact you when a place comes free. This is not a confirmed tenancy, and nothing is paid through this form.`,
      reference: 'Your reference',
      tip: 'Never pay a deposit or fee before you have seen the place and signed a lease.',
    },
  },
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
