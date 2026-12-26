import { createRouter, createWebHistory } from 'vue-router'
import DashboardView from '../views/DashboardView.vue'
import ProfilesView from '../views/ProfilesView.vue'
const ProfileEditView = () => import('../views/ProfileEditView.vue')
const BudgetView = () => import('../views/BudgetView.vue')
const PurchasesView = () => import('../views/PurchasesView.vue')
const RequestsView = () => import('../views/RequestsView.vue')
const NotificationsView = () => import('../views/NotificationsView.vue')
const SettingsView = () => import('../views/SettingsView.vue')
const AnalysesView = () => import('../views/AnalysesView.vue')
export default createRouter({history:createWebHistory(import.meta.env.BASE_URL),routes:[
 {path:'/',name:'dashboard',component:DashboardView},
 {path:'/analyses',component:AnalysesView},
 {path:'/analyses/:month',component:AnalysesView,beforeEnter:to=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(to.params.month))||'/analyses'},
 {path:'/purchases',component:PurchasesView},
 {path:'/budget',component:BudgetView},
 {path:'/requests',component:RequestsView},
 {path:'/wish-lists',redirect:to=>({path:'/requests',query:{...to.query,view:'wishes'}})},
 {path:'/approvals',redirect:to=>({path:'/requests',query:{...to.query,view:'approvals'}})},
 {path:'/notifications',component:NotificationsView},
 {path:'/profiles',component:ProfilesView},
 {path:'/profiles/:id/edit',component:ProfileEditView},
 {path:'/settings',component:SettingsView},
 {path:'/:pathMatch(.*)*',redirect:'/'},
],scrollBehavior:()=>({top:0})})
