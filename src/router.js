import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import PostListView from './views/PostListView.vue'
import PostView from './views/PostView.vue'
import AboutView from './views/AboutView.vue'

// 使用 hash 路由：GitHub Pages 上刷新/直达任意页面都不会 404
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/posts', name: 'posts', component: PostListView },
    { path: '/post/:slug', name: 'post', component: PostView, props: true },
    { path: '/about', name: 'about', component: AboutView },
    { path: '/music', name: 'music', component: () => import('./views/MusicView.vue') },
    { path: '/lab', name: 'lab', component: () => import('./views/LabView.vue') },
  ],
  scrollBehavior(to, from) {
    if (to.name === "lab" && from.name === "lab") return false
    return { top: 0 }
  },
})

const base = import.meta.env.BASE_URL
const transitionArts = [
  `${base}page-transition-blue.png`,
  `${base}page-transition-your-name.png`,
  `${base}page-transition-weathering-with-you.png`,
]
let transitionArtIndex = 0

router.beforeEach((to, from) => {
  if (from.matched.length) {
    transitionArtIndex = (transitionArtIndex + 1) % transitionArts.length
    document.body.style.setProperty(
      '--route-transition-art',
      `url("${transitionArts[transitionArtIndex]}")`,
    )
  }
})

export default router
