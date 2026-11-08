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
  reportForm: {
    kind: 'What would you like to report?',
    category: 'What is it about?',
    categoryPlaceholder: 'Choose one',
    urgency: 'How urgent is it?',
    unit: 'Where is it?',
    unitElsewhere: 'Somewhere else, such as a shared area or the grounds',
    unitPlaceholder: 'Choose your unit',
    unitTyped: 'Unit or area (optional)',
    unitTypedPlaceholder: 'For example, Flat 3 or the car park',
    description: 'What is the problem?',
    descriptionHint: 'Say what is wrong, where exactly, and since when.',
    name: 'Your name',
    phone: 'Your phone number',
    phoneHint: 'The property manager may call you about this report.',
    country: 'Country code',
    fallbackController: 'the property manager',
    consent: (controller: string) =>
      `I agree that ${controller} can use these details to deal with this report, and that Assetta stores them on their behalf on servers outside Zambia.`,
    adult: 'I am 18 or older.',
    privacyLink: 'How your details are used',
    submit: 'Send report',
    sending: 'Sending…',
    botCheck: 'Checking you are a person…',
    charactersLeft: (left: number) => `${left} characters left`,
    emergencyCall: 'Emergency number for this property',
    errors: {
      invalid: 'Please check the highlighted answers.',
      'check-failed': 'We could not confirm you are a person. Please try again.',
      'rate-limited': 'Too many reports have come from this connection. Please try again later.',
      unavailable: 'Reports cannot be sent right now. Please try again later.',
      'too-large': 'Your description is too long. Please shorten it and try again.',
      failed: 'Your report was not sent. Check your connection and try again. What you typed is still here.',
    },
    unavailable: 'Reports cannot be sent from this page right now. Please try again later, or contact your property manager directly.',
    success: {
      title: 'Report sent',
      body: (controller: string) =>
        `${controller.charAt(0).toUpperCase()}${controller.slice(1)} has your report. Nobody watches this form around the clock, so in an emergency contact them directly.`,
      reference: 'Your reference',
      track: 'Check progress',
      trackHint: 'Keep this link. It shows the status of your report, and nothing else about you.',
      copy: 'Copy link',
      copied: 'Link copied',
      another: 'Report something else',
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
