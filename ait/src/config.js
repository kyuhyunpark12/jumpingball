// 점핑볼 settings for the Toss app build. Fill these from the Apps in Toss console and the server deploy. No secrets here.
export const JB_CONFIG = {
  apiBase: 'https://jumpingball-api.kyuhyun-park1203.workers.dev', // ranking server (deployed Dec 29; empty: sample ranking)
  adGroupId: 'TODO-AD_GROUP_ID',            // console: rewarded ad group id
  lifeMax: 3,                               // lives you can hold
  lifeMinutes: 5,                           // minutes for one life to come back
  appVersion: '0.9.6',
  devTools: false,                          // hides the test buttons (lives 0/full, next stage)
};
