/**
 * The EstateCamp Terms of Service, shown in the sign-up dialog and on the
 * public /terms page. The version a company accepts is recorded on the
 * server (Company::TERMS_VERSION): change that version whenever this text
 * changes, so every acceptance points to the words that were agreed.
 *
 * Each section has `paragraphs`, and optionally `points` listed after them.
 */
export const TERMS_TITLE = 'Software Usage, Data Responsibility & Liability Agreement';

export const TERMS_INTRO = 'By registering and using this Camp Management System, I, on behalf of my company, acknowledge and agree to the following terms:';

export const TERMS_SECTIONS = [
    {
        id: 'authorised-use',
        title: 'Authorised use',
        paragraphs: [
            'I confirm that I am authorised to use this software for managing my company’s properties, buildings, labour camps, occupants, tenants, landlords, employees, payments, agreements, contracts and related management activities.',
        ],
    },
    {
        id: 'provider-role',
        title: 'Software provider’s role',
        paragraphs: [
            'I understand that the software provider is only providing a digital software platform, system access and login credentials to facilitate property and camp management. The software provider is not the owner, landlord, tenant, property manager, broker, contracting party or representative of any property or transaction entered into the system.',
        ],
    },
    {
        id: 'customer-responsibility',
        title: 'Customer responsibility',
        paragraphs: [
            'I accept full responsibility for all properties, business operations, management activities, occupants, tenants, landlords, employees, contracts, payments, transactions, uploaded documents and information managed through my account.',
        ],
    },
    {
        id: 'data-accuracy',
        title: 'Data accuracy and ownership',
        paragraphs: [
            'I confirm that all information and documents uploaded or entered into the software are accurate, lawful and provided with the necessary authorisation. I am responsible for obtaining all required permissions and consents from property owners, tenants, occupants, employees and other relevant parties.',
        ],
    },
    {
        id: 'data-protection',
        title: 'Data protection and confidentiality',
        paragraphs: [
            'I am responsible for ensuring that my company and its authorised users handle, access, share and manage property-related and personal information lawfully. I must ensure that login credentials are kept confidential and are not shared with unauthorised persons.',
        ],
    },
    {
        id: 'account-security',
        title: 'Account security',
        paragraphs: [
            'I am responsible for all activities conducted through my company’s accounts and authorised user credentials. I must immediately notify the software provider if I become aware of suspected unauthorised access, compromised credentials or suspicious account activity.',
        ],
    },
    {
        id: 'contracts',
        title: 'Contracts and legal compliance',
        paragraphs: [
            'I am solely responsible for the preparation, verification, execution, validity and legal compliance of all contracts, agreements, tenancy arrangements, property documents, licences, permits and transactions managed through the software.',
        ],
    },
    {
        id: 'third-party-claims',
        title: 'Third-party claims',
        paragraphs: [
            'I accept responsibility for disputes, claims, complaints, losses or legal proceedings arising from my company’s property management activities, uploaded information, contracts, transactions, employees or authorised users, except to the extent caused by the software provider’s own breach of law, contractual obligations or other legally recognised liability.',
        ],
    },
    {
        id: 'cybersecurity',
        title: 'Cybersecurity and technical limitations',
        paragraphs: [
            'I understand that no online software system can guarantee uninterrupted operation or absolute protection against all cyberattacks, hacking, internet failures, malicious activities or unauthorised third-party access. The software provider will implement reasonable and appropriate security measures but cannot guarantee that such incidents will never occur.',
        ],
    },
    {
        id: 'availability',
        title: 'Service availability and data loss',
        paragraphs: [
            'I acknowledge that technical maintenance, system interruptions, internet failures, third-party service disruptions or unforeseen technical incidents may affect software availability. I am responsible for maintaining appropriate copies of important business records and documents. This clause does not exclude any mandatory data protection, security, backup or notification obligations of the software provider.',
        ],
    },
    {
        id: 'indemnification',
        title: 'Customer indemnification',
        paragraphs: [
            'To the extent permitted by applicable law, I agree to indemnify the software provider against third-party claims, losses, damages and reasonable legal expenses arising from my company’s unlawful activities, inaccurate information, unauthorised data uploads, contractual disputes or breach of these terms, except where such claims result from the software provider’s own breach, negligence or legally recognised liability.',
        ],
    },
    {
        id: 'limitation',
        title: 'Limitation of responsibility',
        paragraphs: [
            'The software provider shall not be responsible for the customer’s property ownership disputes, rental disputes, occupant disputes, payment disputes, inaccurate records, unauthorised transactions or failure to comply with applicable laws, except to the extent such responsibility arises from the software provider’s own acts, omissions or legal obligations.',
        ],
    },
    {
        id: 'suspension',
        title: 'Account suspension',
        paragraphs: [
            'The software provider reserves the right to restrict or suspend access where there is suspected misuse, fraudulent activity, unlawful use, security threats or a legal requirement, subject to applicable law and contractual obligations.',
        ],
    },
    {
        id: 'acceptance',
        title: 'Acceptance',
        paragraphs: [
            'By checking the acceptance box and submitting my registration, I confirm that I have read, understood and agreed to these Software Usage Terms and Customer Responsibility Agreement on behalf of my company.',
        ],
    },
    {
        id: 'law',
        title: 'Governing law',
        paragraphs: ['This agreement shall be governed by the applicable laws of the United Arab Emirates and the Emirate of Dubai, as applicable.'],
    },
];

/**
 * The version (its effective date, YYYY-MM-DD) as a readable date.
 */
export const formatTermsDate = (version) =>
    new Date(`${version}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
