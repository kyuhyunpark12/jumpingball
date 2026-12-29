// 점핑볼 settings for the Toss app build. Fill these from the Apps in Toss console and the server deploy. No secrets here.
export const JB_CONFIG = {
  apiBase: 'https://jumpingball-api.kyuhyun-park1203.workers.dev', // ranking server (deployed Dec 29; empty: sample ranking)
  adGroupId: 'TODO-AD_GROUP_ID',            // console: rewarded ad group id
  inviteModuleId: 'TODO-INVITE_MODULE_ID',  // console: share reward module id
  inviteDailyMax: 5,
  appVersion: '0.9.5',
  devTools: false,                          // hides the test buttons (coins 0/5, next stage)
};
