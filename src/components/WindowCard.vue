<template>
    <el-card class="window-card" shadow="hover" :body-style="{ padding: '14px' }">
        <!-- 卡片头部：窗户编号及状态 -->
        <template #header>
            <div class="card-header">
                <span class="title">
                    <el-icon v-if="data.fan" class="title-icon">
                        <WindPower />
                    </el-icon>
                    <el-icon v-else class="title-icon">
                        <Grid />
                    </el-icon>
                    <span class="title" :class="data.fan ? 'is-fan' : ''">{{ data.fan ? '风机窗' : '自然窗' }} #{{ seqNo }}</span>
                </span>
                <el-tag :class="['status-badge', `status-${data.status}`]" size="small">
                    {{ formatStatus('window', data.status) }}
                </el-tag>
            </div>
        </template>

        <!-- 1. 主设备：窗体控制 -->
        <div class="control-row">
            <!-- <span class="section-label">窗体控制</span> -->
            <el-button-group size="small" class="full-btn-group">
                <el-button :type="data.blower ? 'primary' : 'success'" :disabled="[1, 4].includes(data.status)"
                    @click="onControl('window', data.id, WindowActionEnum.OPEN)">开窗</el-button>
                <el-button :disabled="checkWinState"
                    @click="onControl('window', data.id, WindowActionEnum.CLOSE)">关窗</el-button>
                <el-button @click="onControl('window', data.id, WindowActionEnum.STOP)">停止</el-button>
            </el-button-group>
        </div>


        <div class="sub-devices-wrapper" v-if="data.valve || data.fan">
            <!-- 阀门控制 -->
            <div v-if="data.valve" class="sub-device-box">
                <div class="dev-header">
                    <span class="sub-title">⚙️阀门#{{ data.valve.index + 1 }}</span>
                    <el-tag :class="['status-badge', `status-${data.valve.status}`]" size="small">
                        {{ formatStatus('window', data.valve.status) }}
                    </el-tag>
                </div>
                <div class="dev-actions">
                    <el-button-group size="small" class="sub-btn-group">
                        <el-button type="success" :disabled="[1, 4].includes(data.valve.status)" plain
                            @click="onControl('valve', data.valve.id, WindowActionEnum.OPEN)">开</el-button>
                        <el-button type="warning" :disabled="canShutValve" plain
                            @click="onControl('valve', data.valve.id, WindowActionEnum.CLOSE)">关</el-button>
                        <el-button type="info" plain
                            @click="onControl('valve', data.valve.id, WindowActionEnum.STOP)">停</el-button>
                    </el-button-group>
                </div>
            </div>

            <div v-if="data.valve" class="divider"></div>

            <!-- 风机控制 -->
            <div v-if="data.fan" class="sub-device-box">
                <div class="dev-header">
                    <span class="sub-title">🌀风机#{{ data.fan.index + 1 }}</span>
                    <el-tag :class="['status-badge', `status-${data.fan.status}`]" size="small">
                        {{ formatStatus('fan', data.fan.status) }}
                    </el-tag>
                </div>

                <!-- 提示：若需严格限制“阀门全开后才允许开风机”，可在 disabled 中追加：|| (data.valve && data.valve.status != 1) -->
                <div class="dev-actions">
                    <el-button-group size="small" class="sub-btn-group">
                        <el-button type="primary" :disabled="data.fan.status == 1 || canFanMove" plain
                            @click="onControl('fan', data.fan.id, BlowerActionEnum.FORWARD)">正</el-button>
                        <el-button type="success" :disabled="data.fan.status == 2 || canFanMove" plain
                            @click="onControl('fan', data.fan.id, BlowerActionEnum.REVERSE)">反</el-button>
                        <el-button type="info" plain
                            @click="onControl('fan', data.fan.id, BlowerActionEnum.STOP)">停</el-button>
                    </el-button-group>
                </div>
            </div>
        </div>
    </el-card>
</template>

<script setup>
import { WindPower, Grid } from '@element-plus/icons-vue'
import { useWindowControlStore, WindowActionEnum, AcState, FanActionEnum, BlowerActionEnum, AcActionEnum } from '../store/WindowControl'
import { computed } from 'vue';
import { number } from 'echarts';
const props = defineProps({
    data: { type: Object, required: true },
    seqNo: { typpe: number, required: false }
})

const emit = defineEmits(['action'])

const onControl = (type, id, action) => {
    emit('action', { type, id, action })
}

// const store = useWindowControlStore()
// 状态文字格式化
//  winDoorStatusMap = { 0: '初始化', 1: '正在打开', 2: '正在关闭', 3: '停', 4: '开到位', 5: '关到位', 6: '故障' }
//  fanStatusMap = { 0: '初始化', 1: '正转', 2: '反转', 3: '停', 6: '故障' }
//  exhaustStatusMap = { 0: '初始化', 1: '正在开启', 3: '停', 6: '故障' }
const formatStatus = (type, status) => {
    const map = {
        window: { 0: '初始化', 1: '正在打开', 2: '正在关闭', 3: '停', 4: '开到位', 5: '关到位', 6: '故障' },
        // fan: { 0: '初始化', 1: '正在开启', 3: '停', 6: '故障' },
        fan: { 0: '初始化', 1: '正转', 2: '反转', 3: '停', 6: '故障' },
        ac: { 0: '停止', 1: '运行' }
    }
    let statusVal = map[type]?.[status] || '未知'
    // console.log('status val:', statusVal)
    return statusVal
}

// check if window can shut
const checkWinState = computed(() => {
    // console.log('check dev state:', props.data)
    let window = props.data
    let result = [2, 5].includes(window.status)
    if (window.fan) {
        result ||= [1, 2].includes(window.fan.status)
    }

    return result
})

const canShutValve = computed(() => {
    // console.log('check dev state:', props.data)
    let window = props.data
    let result = [2, 5].includes(window.valve.status)
    if (window.fan) {
        result ||= [1, 2].includes(window.fan.status)
    }
    return result
})

const canFanMove = computed(() => {
    // console.log('check dev state:', props.data)
    let window = props.data
    let result = window.status != 4
    if (window.valve) {
        result ||= window.valve.status != 4
    }
    return result
})

// 动态计算 Element Plus 标签颜色
const getWindowTagType = (status) => {
    if (status === 'open') return 'success'
    if (status === 'close') return 'info'
    return 'warning'
}

const getBlowerTagType = (status) => {
    if (status === 'forward') return 'primary'
    if (status === 'reverse') return 'success'
    return 'info'
}
</script>
<style scoped>
.window-card {
    margin-bottom: 16px;
    background-color: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
}

/* 压缩 el-card 默认过宽的 header 内边距 */
:deep(.el-card__header) {
    padding: 10px 14px;
    background-color: #ffffff;
    border-bottom: 1px solid #edf2f7;
}

:deep(.el-card__body) {
    /* width: 360px; */
    padding: 10px 0px;
}

.card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
}



.card-header .title {
    font-size: 15px;
    font-weight: 600;
    color: #1e293b;
    display: flex;
    align-items: center;
    gap: 6px;
}

/* 风机窗背景色（示例：淡蓝色） */
.title.is-fan {
    background-color: #78abe9;
    /* color: #409eff; */
    /* 可选：同步调整文字和图标颜色 */
}

/* 自然窗背景色（示例：淡绿色） */
/* .title.is-natural {
    background-color: #f0f9eb;
    color: #67c23a;
    可选：同步调整文字和图标颜色
} */

.title-icon {
    color: #3b82f6;
    font-size: 16px;
}

/* 窗体主控制行 */
.control-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background-color: #ffffff;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid #eef2f6;
}

.section-label {
    font-size: 13px;
    font-weight: 500;
    color: #64748b;
}

/* 附属设备容器 */
.sub-devices-wrapper {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px dashed #cbd5e1;
    align-items: stretch;
    gap: 10px;
}

/* 单个子设备区块：均分宽度 */
.sub-device-box {
    flex: 1;
    min-width: 0;
    /* 防止内容撑破 flex 子项 */
    display: flex;
    background-color: #ffffff;
    padding: 4px;
    border-radius: 6px;
    border: 1px solid #eef2f6;

    flex-direction: column;
    justify-content: space-between;
    /* flex-direction: column;时gap表示垂直距离 */
    gap: 10px;
}

.dev-actions {
    width: 100%;
}

.dev-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.sub-title {
    font-size: 13px;
    font-weight: 600;
    color: #334155;
    white-space: nowrap;
}

/* 让子设备内的三个按钮等宽平铺，视觉更整齐 */
.sub-btn-group {
    display: flex;
    width: 100%;
}

.sub-btn-group :deep(.el-button) {
    flex: 1;
    padding: 5px 4px;
}

/* 中间竖向分割线 */
.divider {
    width: 1px;
    background-color: #1fad2b;
    flex-shrink: 0;
}

/* 状态徽章样式 */
.status-badge {
    font-size: 11px;
    height: 20px;
    line-height: 18px;
    padding: 0 6px;
    border-radius: 10px !important;
    border: none !important;
    font-weight: 500;
    color: #909399;
}

.status-0 {
    background: #cfc8c3;
}


/*  开启 */
.status-1 {
    background: #67c23a;
}

/* 关闭 */
.status-2 {
    background: #c58282;
}

/*  停止*/
.status-3 {
    background: #e6a23c;
    animation: pulse 1s infinite;
}

/*  开到位*/
.status-4 {
    background: #37b972;
}

/*  关到位*/
.status-5 {
    background: #4e4848;
}

/*  窗故障*/
.status-6 {
    background: #d4b710;
}
</style>