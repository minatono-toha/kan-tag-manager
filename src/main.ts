import './assets/main.css'
import './assets/theme.css'
import './assets/tailwind.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'


import App from './App.vue'
import { removeV1MasterCache } from './utils/legacyCleanup'


const app = createApp(App)
const pinia = createPinia()


app.use(pinia)

app.mount('#app')

// 表示には関係しないので、起動の後に回す
setTimeout(() => void removeV1MasterCache(), 3000)
