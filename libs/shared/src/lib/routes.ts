export const API_PREFIX = '/internal/v1';

type Method = 'GET' | 'POST';
interface RouteDef {
  readonly method: Method;
  readonly path: string;
  readonly binary?: true;
  readonly multipart?: true;
  readonly redirect?: true;
  readonly public?: true;
  readonly printToken?: true;
}

const get = <P extends string>(path: P) => ({ method: 'GET', path }) as const;
const post = <P extends string>(path: P) => ({ method: 'POST', path }) as const;
const binary = <R extends RouteDef>(r: R) => ({ ...r, binary: true }) as const;
const multipart = <R extends RouteDef>(r: R) => ({ ...r, multipart: true }) as const;
const pub = <R extends RouteDef>(r: R) => ({ ...r, public: true }) as const;
const redirect = <R extends RouteDef>(r: R) => ({ ...r, redirect: true }) as const;
const printToken = <R extends RouteDef>(r: R) => ({ ...r, printToken: true }) as const;

export const API_ROUTES = {
  auth: {
    base: 'auth',
    login: pub(redirect(get('login'))),
    callback: pub(redirect(get('callback'))),
    logout: post('logout'),
    session: pub(get('session')),
    loginPage: pub(get('login-page')),
    logo: pub(binary(get('branding/logo'))),
  },

  me: {
    base: 'me',
    voiceContext: get('voice-context'),
    voiceOptions: get('voice-options'),
    upcomingEvents: get('upcoming-events'),
    archivedEvents: get('archived-events'),
    folders: get('folders'),
    uploadSummary: get('upload-summary'),
    myUploads: get('my-uploads'),
    folderOverview: get('folders/:folderId/overview'),
    folderScores: get('folders/:folderId/scores'),
    eventOverview: get('events/:eventId/overview'),
    eventSetlist: get('events/:eventId/setlist'),
    tags: get('tags'),
    clubTagScores: get('club-tags/:tagId/scores'),
    personalTagScores: get('personal-tags/:tagId/scores'),
    scoreOverview: get('scores/:scoreId/overview'),
    profile: get('profile'),
    memberData: get('member-data'),
    memberConsents: get('member-consents'),
    decideConsent: post('member-consents/decide'),
    changeRequests: get('change-requests'),
    createChangeRequest: post('change-requests/create'),
    withdrawChangeRequest: post('change-requests/:requestId/withdraw'),
    dataExport: binary(get('data-export')),
    sheetPdf: binary(get('sheets/:sheetId/pdf')),
    folderZip: binary(get('folders/:folderId/zip')),
    eventZip: binary(get('events/:eventId/zip')),
    selectionZip: binary(post('downloads/selection-zip')),
    setVoices: post('profile/set-voices'),
    createPersonalTag: post('personal-tags/create'),
    renamePersonalTag: post('personal-tags/:tagId/rename'),
    deletePersonalTag: post('personal-tags/:tagId/delete'),
    addPersonalTag: post('scores/:scoreId/add-personal-tag'),
    removePersonalTag: post('scores/:scoreId/remove-personal-tag'),
  },

  uploads: {
    base: 'uploads',
    voiceSuggestions: get('voice-suggestions'),
    scoreSuggestions: get('score-suggestions'),
    scoreSearch: get('score-search'),
    occupiedVoices: get('occupied-voices'),
    uploadSheets: multipart(post('sheets/upload')),
  },

  review: {
    base: 'review',
    queue: get('queue'),
    uploadDetails: get('uploads/:uploadId/details'),
    uploadPdf: binary(get('uploads/:uploadId/pdf')),
    approve: post('uploads/:uploadId/approve'),
    reject: post('uploads/:uploadId/reject'),
  },

  scores: {
    base: 'scores',
    scoreTable: get('score-table'),
    scoreTableExport: binary(get('score-table/export')),
    fieldDefinitions: get('field-definitions'),
    ensembleOptions: get('ensemble-options'),
    tagOptions: get('tag-options'),
    scoreDetails: get('scores/:scoreId/details'),
    scoreCompleteness: get('scores/:scoreId/completeness'),
    scoreSheets: get('scores/:scoreId/sheets'),
    scoreFolders: get('scores/:scoreId/folders'),
    sheetPdf: binary(get('sheets/:sheetId/pdf')),
    createScore: post('scores/create'),
    updateScoreDetails: post('scores/:scoreId/update-details'),
    deleteScore: post('scores/:scoreId/delete'),
    deleteSheet: post('sheets/:sheetId/delete'),
    createField: post('field-definitions/create'),
    updateField: post('field-definitions/:fieldId/update-definition'),
    deleteField: post('field-definitions/:fieldId/delete'),
    reorderFields: post('field-definitions/reorder'),
    fieldUsage: get('field-definitions/:fieldId/usage'),
    importScores: post('scores/import'),
  },

  voices: {
    base: 'voices',
    voiceList: get('voice-list'),
    instrumentSuggestions: get('instrument-suggestions'),
    createVoice: post('voices/create'),
    updateVoice: post('voices/:voiceId/update-details'),
    setSubstitutes: post('voices/:voiceId/set-substitutes'),
    deleteVoice: post('voices/:voiceId/delete'),
    renameInstrument: post('instruments/:instrumentId/rename'),
    reorderInstruments: post('instruments/reorder'),
    reorderVoices: post('instruments/:instrumentId/reorder-voices'),
  },

  folders: {
    base: 'folders',
    ensembleOptions: get('ensemble-options'),
    folderList: get('folder-list'),
    folderDetails: get('folders/:folderId/details'),
    folderEntries: get('folders/:folderId/entries'),
    scoreCandidates: get('folders/:folderId/score-candidates'),
    createFolder: post('folders/create'),
    renameFolder: post('folders/:folderId/rename'),
    setVisibility: post('folders/:folderId/set-visibility'),
    addScore: post('folders/:folderId/add-score'),
    setScoreNumber: post('folders/:folderId/set-score-number'),
    removeScore: post('folders/:folderId/remove-score'),
    deleteFolder: post('folders/:folderId/delete'),
  },

  events: {
    base: 'events',
    ensembleOptions: get('ensemble-options'),
    eventList: get('event-list'),
    eventDetails: get('events/:eventId/details'),
    setlist: get('events/:eventId/setlist'),
    scoreCandidates: get('events/:eventId/score-candidates'),
    createEvent: post('events/create'),
    updateDetails: post('events/:eventId/update-details'),
    setVisibility: post('events/:eventId/set-visibility'),
    setSetlist: post('events/:eventId/set-setlist'),
    deleteEvent: post('events/:eventId/delete'),
  },

  tags: {
    base: 'tags',
    clubTagList: get('club-tag-list'),
    createTag: post('club-tags/create'),
    renameTag: post('club-tags/:tagId/rename'),
    deleteTag: post('club-tags/:tagId/delete'),
  },

  print: {
    base: 'print',
    printPlan: get('print-plan'),
    printJob: post('print-job'),
    printJobDocument: printToken(binary(get('print-job/:token/documents/:index'))),
    closePrintJob: post('print-job/:token/close'),
  },

  system: {
    base: 'system',
    userTable: get('user-table'),
    userAssignmentOptions: get('user-assignment-options'),
    userDetails: get('users/:userId/details'),
    setMembership: post('users/:userId/set-membership'),
    removeMembership: post('users/:userId/remove-membership'),
    setUserVoices: post('users/:userId/set-voices'),
    blockUser: post('users/:userId/block'),
    unblockUser: post('users/:userId/unblock'),
    setAdmin: post('users/:userId/set-admin'),
    deleteUser: post('users/:userId/delete'),
    ensembleList: get('ensemble-list'),
    ensembleOptions: get('ensemble-options'),
    ensembleDetails: get('ensembles/:ensembleId/details'),
    ensembleLineup: get('ensembles/:ensembleId/lineup'),
    ensembleMembers: get('ensembles/:ensembleId/members'),
    createEnsemble: post('ensembles/create'),
    renameEnsemble: post('ensembles/:ensembleId/rename'),
    moveEnsemble: post('ensembles/:ensembleId/set-parent'),
    archiveEnsemble: post('ensembles/:ensembleId/archive'),
    unarchiveEnsemble: post('ensembles/:ensembleId/unarchive'),
    setLineup: post('ensembles/:ensembleId/set-lineup'),
    applyLineupTemplate: post('ensembles/:ensembleId/apply-lineup-template'),
    ensemblePrintRules: get('ensembles/:ensembleId/print-rules'),
    setPrintRules: post('ensembles/:ensembleId/set-print-rules'),
    resetPrintRules: post('ensembles/:ensembleId/reset-print-rules'),
    roleList: get('role-list'),
    permissionCatalog: get('permission-catalog'),
    roleDetails: get('roles/:roleId/details'),
    createRole: post('roles/create'),
    renameRole: post('roles/:roleId/rename'),
    setPermissions: post('roles/:roleId/set-permissions'),
    deleteRole: post('roles/:roleId/delete'),
    resetRole: post('roles/:roleId/reset-to-default'),
    resetAllRoles: post('roles/reset-defaults'),
    config: get('config'),
    configDefaultOptions: get('config/default-options'),
    updateClub: post('config/update-club'),
    updateDefaults: post('config/update-defaults'),
    updatePrint: post('config/update-print'),
    uploadLogo: multipart(post('config/upload-logo')),
    removeLogo: post('config/remove-logo'),
    legalSettings: get('legal/settings'),
    legalStatus: get('legal/status'),
    updateLegalSettings: post('legal/update-settings'),
    legalPreview: post('legal/preview'),
    acceptLegalTemplate: post('legal/accept-template-version'),
  },

  publicLegal: {
    base: 'public/legal',
    imprint: pub(get('imprint')),
    privacy: pub(get('privacy')),
  },

  memberSettings: {
    base: 'member-settings',
    rules: get('rules'),
    saveRule: post('rules/save'),
    deleteRuleVersion: post('rules/:versionId/delete'),
    memberNumber: get('member-number'),
    saveMemberNumber: post('save-member-number'),
    checkSettings: get('checks'),
    saveCheckSettings: post('save-checks'),
    qualificationTypes: get('qualification-types'),
    saveQualificationType: post('qualification-types/save'),
    applyQualificationTemplate: post('qualification-types/apply-template'),
    archiveQualificationType: post('qualification-types/:typeId/archive'),
    previewHonorRule: post('honor-rules/preview'),
    consentTypes: get('consent-types'),
    saveConsentType: post('consent-types/save'),
    newConsentText: post('consent-types/:typeId/new-text-version'),
    retention: get('retention'),
    saveRetention: post('retention/save'),
    joinSettings: get('join-settings'),
    saveJoinSettings: post('join-settings/save'),
    memberFields: get('member-fields'),
    createMemberField: post('member-fields/create'),
    updateMemberField: post('member-fields/:fieldId/update'),
    deleteMemberField: post('member-fields/:fieldId/delete'),
    reorderMemberFields: post('member-fields/reorder'),
  },

  members: {
    base: 'members',
    list: get('list'),
    listIds: get('list-ids'),
    filterOptions: get('filter-options'),
    createForm: get('create-form'),
    duplicateCheck: get('duplicate-check'),
    create: post('create'),
    header: get(':memberId/header'),
    masterData: get(':memberId/master-data'),
    updateMasterData: post(':memberId/update-master-data'),
    addGuardian: post(':memberId/add-guardian'),
    removeGuardian: post(':memberId/remove-guardian'),
    updateEmergencyContacts: post(':memberId/update-emergency-contacts'),
    ensembles: get(':memberId/ensembles'),
    changeEnsembles: post(':memberId/change-ensembles'),
    statusHistory: get(':memberId/status-history'),
    changeStatus: post(':memberId/change-status'),
    exitPreview: get(':memberId/exit-preview'),
    exit: post(':memberId/exit'),
    delete: post(':memberId/delete'),
    navCounts: get('nav-counts'),
    membership: get(':memberId/membership'),
    createMembership: post(':memberId/create-membership'),
    recordTrainingProof: post(':memberId/record-training-proof'),
    qualifications: get(':memberId/qualifications'),
    addQualification: post(':memberId/add-qualification'),
    updateQualification: post(':memberId/qualifications/:qualificationId/update'),
    removeQualification: post(':memberId/qualifications/:qualificationId/remove'),
    criminalRecordNotes: get(':memberId/criminal-record-notes'),
    addCriminalRecordNote: post(':memberId/add-criminal-record-note'),
    honors: get(':memberId/honors'),
    addHonor: post(':memberId/add-honor'),
    removeHonor: post(':memberId/honors/:honorId/remove'),
    offices: get(':memberId/offices'),
    addOffice: post(':memberId/add-office'),
    endOffice: post(':memberId/offices/:officeId/end'),
    consents: get(':memberId/consents'),
    recordConsent: post(':memberId/record-consent'),
    account: get(':memberId/account'),
    confirmAccountPermission: post(':memberId/confirm-account-permission'),
    createIdpAccount: post(':memberId/create-idp-account'),
    linkableAccounts: get(':memberId/linkable-accounts'),
    linkAccount: post(':memberId/link-account'),
    unlinkAccount: post(':memberId/unlink-account'),
    lockAccount: post(':memberId/lock-account'),
    changeRequests: get(':memberId/change-requests'),
    audit: get(':memberId/audit'),
    dataExport: binary(get(':memberId/data-export')),
  },

  requests: {
    base: 'requests',
    inbox: get('inbox'),
    application: get('applications/:applicationId'),
    acceptApplication: post('applications/:applicationId/accept'),
    rejectApplication: post('applications/:applicationId/reject'),
    resendConfirmation: post('applications/:applicationId/resend-confirmation'),
    change: get('changes/:requestId'),
    applyChange: post('changes/:requestId/apply'),
    rejectChange: post('changes/:requestId/reject'),
  },

  memberArchive: {
    base: 'member-archive',
    list: get('list'),
    reduceNow: post(':memberId/reduce-now'),
  },

  forms: {
    base: 'forms',
    overview: get('overview'),
    checkBatch: post('check-batch'),
    issueBatch: post('issue-batch'),
    batchPdf: binary(get('batches/:batchId/pdf')),
    blankApplication: binary(get('blank-application')),
    privacyNotice: binary(get('privacy-notice')),
    lookup: get('lookup'),
    recordPaper: post(':code/record-paper'),
    invalidate: post(':code/invalidate'),
  },

  memberImport: {
    base: 'member-import',
    upload: post('upload'),
    history: get('history'),
    mapping: get(':runId/mapping'),
    setMapping: post(':runId/set-mapping'),
    createFields: post(':runId/create-fields'),
    preview: get(':runId/preview'),
    resolveRow: post(':runId/resolve-row'),
    acceptFamily: post(':runId/accept-family'),
    commit: post(':runId/commit'),
    rollback: post(':runId/rollback'),
  },

  join: {
    base: 'join',
    form: pub(get('form')),
    submit: pub(post('submit')),
    confirm: pub(post('confirm')),
  },

  consentCode: {
    base: 'consent-code',
    resolve: pub(get(':code')),
    verify: pub(post(':code/verify')),
    submit: pub(post(':code/submit')),
  },

  audit: {
    base: 'audit',
    entries: get('entries'),
    filterOptions: get('filter-options'),
    export: binary(get('export')),
  },

  honors: {
    base: 'honors',
    due: get('due'),
    proposals: get('proposals'),
    decide: post('proposals/:proposalId/decide'),
    award: post('award'),
    awarded: get('awarded'),
    export: binary(get('export')),
  },

  memberships: {
    base: 'memberships',
    groupSearch: get('group-search'),
    detail: get(':membershipId/detail'),
    addPerson: post(':membershipId/add-person'),
    removePerson: post(':membershipId/remove-person'),
    changeModel: post(':membershipId/change-model'),
    setPayer: post(':membershipId/set-payer'),
    overrideLimit: post(':membershipId/override-limit'),
  },

  reports: {
    base: 'reports',
    catalog: get('catalog'),
    associationStats: get('association-stats'),
    development: get('development'),
    ageStructure: get('age-structure'),
    birthdays: get('birthdays-anniversaries'),
    votingList: get('voting-list'),
    qualifications: get('qualifications'),
    dataQuality: get('data-quality'),
    export: binary(get(':report/export')),
  },

  mailing: {
    base: 'mailing',
    filterOptions: get('filter-options'),
    resolve: post('recipients/resolve'),
    exportRecipients: binary(post('recipients/export')),
    lists: get('lists'),
    saveList: post('lists/save'),
    deleteList: post('lists/:listId/delete'),
    templates: get('templates'),
    saveTemplate: post('templates/save'),
    deleteTemplate: post('templates/:templateId/delete'),
    send: post('send'),
    test: post('test'),
    history: get('history'),
    unsubscribe: pub(post('unsubscribe')),
  },

  checks: {
    base: 'checks',
    summary: get('summary'),
    yearEnd: get('year-end'),
    resolveYearEnd: post('year-end/:caseId/resolve'),
    dataQuality: get('data-quality'),
    deadlines: get('deadlines'),
  },
} as const satisfies Record<string, { base: string } & Record<string, RouteDef | string>>;

export type ApiFeature = keyof typeof API_ROUTES;
export type ApiRouteName<F extends ApiFeature> = Exclude<keyof (typeof API_ROUTES)[F], 'base'>;

export function apiUrl<F extends ApiFeature>(
  feature: F,
  route: ApiRouteName<F>,
  params: Record<string, string> = {},
): string {
  const group = API_ROUTES[feature] as unknown as { base: string } & Record<string, RouteDef>;
  const def = group[route as string];
  const path = def.path.replace(/:([A-Za-z]+)/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`Missing path parameter "${name}" for ${feature}.${String(route)}`);
    return encodeURIComponent(value);
  });
  return `${API_PREFIX}/${group.base}/${path}`;
}
