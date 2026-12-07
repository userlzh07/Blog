import {createApp} from 'vue'
import MusicView from './views/MusicView.vue'
import './studio.css'
if(new URLSearchParams(location.search).get('host')==='fl')document.documentElement.classList.add('fl-embedded')
createApp(MusicView,{standalone:true}).mount('#app')
