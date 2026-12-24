// Шаблон: скопировать в js/firebase-config.js (он в .gitignore) и вписать свои значения.
// apiKey и appId — Firebase Console -> Project settings -> General -> Your apps -> Web app.
// appCheckSiteKey — публичный Key ID score-based веб-ключа Fraud Defense (reCAPTCHA Enterprise):
// Google Cloud Console -> Security -> Fraud Defense -> Create key (Application type Web,
// без "Use checkbox challenge").
// Пока appCheckSiteKey пустой, App Check выключен и сайт работает как раньше.
window.ALTAR_FIREBASE = {
    apiKey: '',
    authDomain: 'church-7e680.firebaseapp.com',
    databaseURL: 'https://church-7e680-default-rtdb.europe-west1.firebasedatabase.app',
    projectId: 'church-7e680',
    appId: '',
    appCheckSiteKey: ''
};
