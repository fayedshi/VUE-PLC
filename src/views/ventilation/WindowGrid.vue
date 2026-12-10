<template>
    <div class="control-container" v-loading="store.loading" element-loading-text="正在读取后端拓扑配置...">
        <div
            style="position: relative; display: flex; align-items: center; justify-content: flex-end; min-height: 40px;">
            <!-- 标题绝对居中 -->
            <h3 style="margin: 0; position: absolute; left: 50%; transform: translateX(-50%);">
                设备控制面板
            </h3>

            <!-- 仓房选择靠右对齐 -->
            <div class="global-header">
                <HouseSelect v-model="selectedHouseIndex" @change="handleHouseChange" />
            </div>
        </div>



        <!-- 当有控制柜数据时，显示多标签页 -->
        <el-tabs v-if="store.cabinList && store.cabinList.length > 0" v-model="activeCabinetTab" type="border-card"
            class="cabinet-tabs" @tab-change="handleTabChange">
            <!-- 循环生成控制柜 Tab -->
            <el-tab-pane v-for="(windowList, index) in store.cabinList" :key="index" :label="index == 0 ? '南墙' : '北墙'"
                :name="index">
                <!-- 每个控制柜内部的独立控制面板 -->
                <div class="panel-box">

                    <!-- 局部面板头部：当前控制柜的模式切换 -->
                    <div class="panel-header">
                        <div class="category-title">
                            <span>模式切换</span>
                        </div>
                        <!-- 绑定当前控制柜自己的控制模式,新沂跟实验仓的控制按钮显示状态不一样，需要区别对待 -->
                        <div class="btn-group">
                            <button :class="{ active: store.controlMode === (selectedHouseIndex == 0 ? 0 : 1) }"
                                @click="switchMode('switch', store.switchIdList[index], 1)">
                                本地
                            </button>
                            <button :class="{ active: store.controlMode === (selectedHouseIndex == 0 ? 1 : 2) }"
                                @click="switchMode('switch', store.switchIdList[index], 2)">
                                远程
                            </button>
                        </div>
                    </div>

                    <!-- 当前控制柜下的设备网格布局 -->
                    <el-row :gutter="5" v-if="windowList && windowList.length > 0">
                        <el-col v-for="(item, index) in windowList" :key="item.id" :xs="24" :sm="12" :md="8" :lg="4">
                            <!-- 传入当前控制柜的设备数据 -->
                            <WindowCard :data="item" :seqNo="item.fan ? item.fan.index + 1 : item.index + 1"
                                @action="handleDeviceAction" />
                        </el-col>
                    </el-row>

                    <!-- 当前控制柜下无设备 -->
                    <el-empty v-else description="该控制柜暂无设备配置" />

                </div>
            </el-tab-pane>
        </el-tabs>

        <!-- 全局无控制柜数据提示 -->
        <el-empty v-else-if="!store.loading" description="暂无控制柜配置数据" />
    </div>
</template>

<script setup lang="ts">
import HouseSelect from '../../components/HouseSelect.vue';
import { useWindowControlStore } from '../../store/WindowControl' // 沿用上一轮回答的 Pinia Store
import WindowCard from '../../components/WindowCard.vue'
import { ref, onBeforeUnmount } from 'vue'

const store = useWindowControlStore()
const selectedHouseIndex = ref()
const activeCabinetTab = ref(0) // 当前选中的控制柜 Tab ID
let socket = null
let isExplicitlyClosed = false

// 监听仓房切换
const handleHouseChange = async () => {
    // 1. 调用 store 里的方法获取该仓房下的所有控制柜及设备拓扑
    activeCabinetTab.value = 0
    await store.initDeviceConfig(selectedHouseIndex.value)
    console.log('len ', store.cabinList.length, 'current house ', selectedHouseIndex.value)
    initWebSocket(selectedHouseIndex.value, activeCabinetTab.value)
    
}

const handleTabChange = () => {
    initWebSocket(selectedHouseIndex.value, activeCabinetTab.value)
}

const switchMode = async (type, id, action) => {
    try {
        await store.controlDevice(selectedHouseIndex.value, activeCabinetTab.value, type, id, action)
        // console.log('result ', result)
        console.log(`控制模式已成功切换`)
    } catch (err) {
        alert('操作失败，请检查 PLC 连接');
    }
}

// 拦截子组件动作并调用 Store
const handleDeviceAction = async ({ type, id, action }) => {
    await store.controlDevice(selectedHouseIndex.value, activeCabinetTab.value, type, id, action)
}


const initWebSocket = (houseIndex: number, ccIndex: number) => {
    if (socket) {
        isExplicitlyClosed = true
        socket.close()
    }
    console.log('starting websocket: houseindex: ', houseIndex, ' ccindex: ', ccIndex)
    socket = new WebSocket(`ws-api/ws/dev-state/${houseIndex}/${ccIndex}`);
    // 连接成功事件
    socket.onopen = () => {
        console.log('成功连接到 Python 后端 WebSocket！');
    };

    // 接收到后端实时数据事件
    socket.onmessage = (event) => {
        // 解析后端传过来的 JSON 字符串
        const statesResp = JSON.parse(event.data);
        console.log('devstate list: ', statesResp)
        // controlMode.value = devStatesObj.value?.['switch'][0]
        store.updateStatus(statesResp, ccIndex)
    };

    // 连接关闭事件
    socket.onclose = () => {
        // console.log('【前端提示】连接已断开，3秒后尝试自动重连...');
        if (!isExplicitlyClosed)
            setTimeout(initWebSocket, 3000); // 掉线自动重连机制
    };

    // 发生错误事件
    socket.onerror = (error) => {
        console.error('【前端提示】WebSocket 发生错误:', error);
    };
};

onBeforeUnmount(() => {
    if (socket) {
        isExplicitlyClosed = true
        socket.close();
        // 切换house/tab时，没必要保持连接，当成手动关闭
        console.log('manually closed websocket')
    }
})

</script>

<style scoped>
.control-container {
    padding: 24px;
    background-color: #f5f7fa;
    min-height: 100vh;
}

/* 全局仓房选择头部 */
.global-header {
    margin-bottom: 16px;
    background: #ffffff;
    padding: 12px 20px;
    border-radius: 8px;
    border: 1px solid #ebeef5;
}

/* Tabs 容器样式 */
/* .cabinet-tabs {
    background: #ffffff;
    border-radius: 8px;
    box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.05);
} */

.panel-box {
    padding: 8px 0;
}

/* 顶部按钮栏容器 */
.panel-header {
    display: flex;
    align-items: center;
    justify-content: left;
    margin-bottom: 20px;
    /* 留出与下方设备卡片的间距 */
    gap: 16px;
}

.cabinet-tabs :deep(.el-tabs__item.is-active) {
    background-color: #e6a23c;
    /* 选中时的背景色 */
    color: #ffffff;
    /* 选中时的文字颜色 */
    border-radius: 4px;
    box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.05);
}

/* .cabinet-tabs :deep(#tab-0.is-active) {
  background-color: #e6a23c;  南墙选中色 
  color: #fff;
}
.cabinet-tabs :deep(#tab-1.is-active) {
  background-color: #86427b; 
  color: #fff;
} */


/* 按钮组包裹盒 */
.btn-group {
    display: flex;
    border-radius: 4px;
    overflow: hidden;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1);
}

.btn-group button {
    padding: 6px 16px;
    border: 1px solid #dcdfe6;
    background: #fff;
    cursor: pointer;
    transition: all 0.3s;
}

.category-title {
    width: 70px;
    flex-shrink: 0;
}

.category-title h3 {
    margin: 0;
    font-size: 16px;
    color: #303133;
}

.btn-group button.active {
    background-color: #409eff;
    color: #ffffff;
    border-color: #409eff;
}
</style>
