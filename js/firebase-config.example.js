// Шаблон конфига Firebase. Настоящий файл — js/firebase-config.js —
// лежит локально и в репозиторий не попадает (он в .gitignore).
// На сайте этот файл генерируется при деплое из секретов GitHub Actions.
window.ALTAR_FIREBASE = {
    apiKey: 'PASTE_PUBLISHABLE_KEY',
    authDomain: 'church-7e680.firebaseapp.com',
    databaseURL: 'https://church-7e680-default-rtdb.europe-west1.firebasedatabase.app',
    projectId: 'church-7e680',
    appId: 'PASTE_APP_ID'
};
