import UserManagement from '../views/user/UserManagement.vue';
import { ElMessage } from 'element-plus';
import { createWebHistory, createRouter } from 'vue-router';

let routes = [

  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/Login.vue'),
    meta: { title: '登录' }
    // redirect: 'curveChart'
    // },
  },
  {
    path: '/changePass',
    name: 'ChangePass',
    component: () => import('../views/user/PassChange.vue'),
    meta: { title: '修改密码', requiresAuth: true }
    // redirect: 'curveChart'
    // },
  },
  {
    path: '/',
    // path: 'ventiMan',
    name: 'VentiMan',
    component: () => import('../views/ventilation/WindowGrid.vue'),
    meta: { title: '手动控制面板' },

      
    children: [
      
      {
        path: 'users',
        name: 'Users',
        component: UserManagement,
        meta: { requiresAuth: true }
      },
      // {
      //   path: 'system',
      //   name: 'System',
      //   component: () => import('../views/SystemLayout.vue'),
      //   meta: { title: '系统主页', requiresAuth: true },
      //   // redirect: 'ventiMan',
      //   redirect: '/system/VentiMan',
      //   children: [
      //     {
      //       path: 'ventiMan',
      //       name: 'VentiMan',
      //       component: () => import('../views/ventilation/WindowGrid.vue'),
      //       meta: { title: '手动控制面板' }

      //     }
      //   ]
      // }
    ]
  }]


const myRouter = createRouter({
  history: createWebHistory(),
  routes
}
)

// myRouter.beforeEach((to, from) => {
//   const token = localStorage.getItem('token');
//   // console.log('my router token:',token)
//   // 如果去往需要登录的页面，但本地没有 token
//   if (to.meta.requiresAuth && !token) {
//     ElMessage.warning('请先登录系统');
//     return ('/login'); // 强制跳转到登录页
//   }
//   // 如果已经登录了，还想去登录页，直接把它拉回首页
//   else if (to.path === '/login' && token) {
//     return ('/');
//   }
// });
export default myRouter;
