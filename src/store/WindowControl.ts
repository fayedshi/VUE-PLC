import { reactive, computed, ref } from 'vue'
import { defineStore } from 'pinia'
import http from '../../api/http';
import { ElMessage } from 'element-plus';

export enum WindowActionEnum {
    OPEN = 1,
    CLOSE = 2,
    STOP = 3,
}

export enum FanActionEnum {
    START = 1,
    STOP = 3,
}

export enum BlowerActionEnum {
    FORWARD = 1,
    REVERSE = 2,
    STOP = 3
}

export enum AcActionEnum {
    START = 1,
    STOP = 2
}

abstract class DeviceState {
    id: number = 0;
    index: number = 0;
    status: number = -1;
}

// 1. 基础状态定义
class WindowState extends DeviceState {
    fan: FanState | null = null
    blower: BlowerState | null = null
}

class FanState extends DeviceState {
    // id: number;
    // index: number;
    // action: WindowActionEnum | null;
    // status: number;
}

class BlowerState extends DeviceState {

}

export class AcState extends DeviceState {

}

// interface TaskState extends DeviceState

abstract class DeviceTask extends DeviceState {
    start: number = 0;
    stop: number = 0
    selected: boolean = false
}

class WindowTask extends DeviceTask {
    start = WindowActionEnum.OPEN;
    stop = WindowActionEnum.CLOSE
    fan: FanTask | null = null
    blower: BlowerTask | null = null
}

class FanTask extends DeviceTask {
}

class BlowerTask extends DeviceTask {
}

class AcTask extends DeviceTask {
    start = AcActionEnum.START
    stop = AcActionEnum.STOP
}

const fanMap = ref<Map<number, number>>(new Map())
const blowerMap = ref<Map<number, number>>(new Map())


export const useWindowControlStore = defineStore('windowControl', () => {
    // --- 模拟解析 YAML 配置 ---

    const loading = ref(false)
    const switchAddress = ref()
    // 初始化/获取后端配置与数据的核心方法
    const initDeviceConfig = async (houseIndex: number) => {
        resetData()
        loading.value = true
        try {
            let config = {
                // windows: { start: 1, end: 18 },
                // fanWindow: { src: [2, 4, 6, 10], target_start: 27 },
                // blowerWindow: { src_start: 11, src_end: 18, target_start: 19 }
            }
            // 1. 从后端获取配置 (后端可以直接返回 JSON 化的 YAML 配置以及当前设备状态)
            const response = await http.get('/api/dev-address', {
                params: {
                    house_index: houseIndex
                }
            })

            console.log('config:', response)
            config = response.data
            // switchAddress.value = config?.['switch'][0]
            // console.log('switchadd ',switchAddress.value)

            // fanMap.value = getDataMap('fanWindow')
            // // console.log('fanMap', fanMap.value)
            // blowerMap.value = getDataMap('blowerWindow')

            // 3. 灌入后端返回的实时状态 (status)
            // 假设后端返回的 currentStatus 结构为 { windows: {...}, fans: {...}, blowers: {...} }
            // Object.assign(windows, currentStatus.windows)
            // Object.assign(fans, currentStatus.fans)
            // Object.assign(blowers, currentStatus.blowers)

            // 初始化所有设备状态
            const cabins = config?.['PLC-Cabin-List']
            cabins.forEach(element => {
                buildWindowList(element)
            });

            console.log('cc list:', cabinList.value)

        } catch (error) {
            console.error('加载窗控配置失败:', error)
            ElMessage.error(`当前房屋[${houseIndex}]配置解析错误，请前往后台检查！`)
        } finally {
            loading.value = false
        }
    }

    // const getDataMap = (key) => {
    //     const idMap = new Map<number, number>()
    //     let subConfig = config?.[key]
    //     if (subConfig.src) {
    //         // console.log('in src')
    //         subConfig.src.forEach((winId: number, index: number) => {
    //             idMap.set(winId, subConfig.target_start + index)
    //         })
    //     } else if (subConfig.src_start) {
    //         // console.log('to src_start')
    //         for (let winId = subConfig.src_start; winId <= subConfig.src_end; winId++) {
    //             const index = winId - subConfig.src_start
    //             idMap.set(winId, subConfig.target_start + index)
    //         }
    //     }
    //     return idMap
    // }

    let socket = null
    let isExplicitlyClosed = false
    const initWebSocket = (houseIndex: number, ccIndex: number) => {
        if (socket) {
            isExplicitlyClosed = true
            socket.close()
        }
        console.log('houseindex: ', houseIndex, ' ccindex: ', ccIndex)
        socket = new WebSocket(`ws-api/ws/dev-state/${houseIndex}/${ccIndex}`);
        // 连接成功事件
        socket.onopen = () => {
            console.log('成功连接到 Python 后端 WebSocket！');
        };

        // 接收到后端实时数据事件
        socket.onmessage = (event) => {
            // 解析后端传过来的 JSON 字符串
            const statesResp = JSON.parse(event.data);
            // console.log('devstate list: ', statesResp)
            // controlMode.value = devStatesObj.value?.['switch'][0]
            updateStatus(statesResp, ccIndex)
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

    const buildWindowList = ((config) => {
        let subConfig = config['mapping']
        let winSrcIds = subConfig?.['window_src'] || []
        // if (subConfig) {
        //     delete subConfig.window_src
        // }
        console.log('winids:', winSrcIds)
        // const windowStateList = []
        let windowRange = config['window'] || []
        const windowStateList = reactive<Record<number, WindowState>>({})
        const fanStart = subConfig['fan_start']
        const valveList = subConfig['valve_list']
        let i = 0, j = 0, valveIndex = 0;
        for (let winId = windowRange[0]; winId <= windowRange[1]; winId++, i++) {
            windowStateList[winId] = { id: winId, status: -1, index: i, fan: null, valve: null }
            if (winId == winSrcIds[j]) {
                windowStateList[winId]['fan'] = { id: fanStart + j, index: j, status: -1 }
                if (valveList[j] != -1) {
                    windowStateList[winId]['valve'] = { id: valveList[j], index: valveIndex++, status: -1 }
                }
                j++
            }
        }


        // let devIndex = 0
        // winSrcIds.forEach((winId: number, index: number) => {
        //     const winState: WindowState = { id: winId, index: index, status: -1, fan: null, valve: null }
        //     Object.keys(subConfig).forEach(key => {
        //         const deviceType = key.substring(0, key.indexOf('_'))
        //         let deviceId = -1
        //         if (key.endsWith('_start')) {
        //             deviceId = subConfig[key] + index // subConfig[key]: 某个设备的起始地址
        //         } else if (key.endsWith('_list')) {
        //             let deviceList = subConfig[key]
        //             //todo: 这里 没有阀门的deviceId为-1，需要做处理
        //             deviceId = deviceList[index]
        //             //winState.fan ={id: deviceList[index], status: -1 }
        //         }
        //         if (deviceId != -1) {
        //             winState[deviceType] = { id: deviceId, index: devIndex++, status: -1 }
        //         }

        //     })
        //     windowStateList[winId] = winState
        // })

        // // add nature windows
        // let windowIds = config['window'] || []
        // // for (let winId = windowIds[0]; winId <= windowIds[1]; winId++) {
        // windowIds.forEach((winId) => {
        //     if (!windowStateList[winId]) {
        //         windowStateList[winId] = { id: winId, status: -1, fan: null, valve: null }
        //     }
        // })
        cabinList.value.push(Object.values(windowStateList))
    })



    // --- 响应式状态定义 ---, key, value键值对类型
    // const windowStateList = ref<WindowState[]>([])
    const cabinList = ref([])


    let fans = reactive<Record<number, FanState>>({})
    let blowers = reactive<Record<number, BlowerState>>({})
    const acs = ref<Record<number, AcState>>({})
    const acStateList = ref<AcState[]>([])
    // 作业设备列表
    const windowTaskList = ref<WindowTask[]>([])
    const acTaskList = ref<AcTask[]>([])

    const resetData = () => {
        // windows.value = {}
        cabinList.value = []
        // List.value = []
        console.log('已成功清空上一个房屋的数据缓存')
    }

    const updateStatus = (devStatesObj, ccIndex) => {
        cabinList.value[ccIndex].forEach((winState) => {
            winState.status = devStatesObj.window[winState.index]
            if (winState.fan) {
                // if (winState.child instanceof FanState) {
                winState.fan.status = devStatesObj.fan[winState.fan.index]
            } else if (winState.valve) {
                winState.valve.status = devStatesObj.valve[winState.valve.index]
            }
        })


        // Object.keys(acs.value).map(Number).map(acId => {
        //     if (Object.keys(devStatesObj).length > 0) {
        //         acs.value[acId].status = devStatesObj.ac[acs.value[acId].index - 1]
        //     }
        // })
        // acStateList.value.forEach((acState) => {
        //     acState.status = devStatesObj.ac[acState.index - 1]
        // })
    }

    // --- 聚合的计算属性：供页面循环渲染使用 ---
    // const windowList = computed(() => {
    //     let list = Object.keys(windows.value).map(Number).map(winId => {
    //         const fanId = fanMap.value.get(winId) as number
    //         const blowerId = blowerMap.value.get(winId) as number
    //         return {
    //             id: winId,
    //             window: windows.value[winId],
    //             fan: fanId ? fans[fanId] : null,
    //             blower: blowerId ? blowers[blowerId] : null,
    //             // label: blowerId ? '门' : '窗'
    //             label: '窗'
    //         }
    //     })

    //     console.log('windowList', list)
    //     return list
    // })

    // const acList = computed(() => {
    //     return Object.keys(acs.value).map(Number).map(acId => {
    //         return {
    //             id: acId,
    //             ac: acs.value[acId],
    //             label: '空调'
    //         }
    //     })
    // })
    const selectedAcList = computed(() =>
        acTaskList.value.filter(acTask => acTask.selected
        )
    )

    const selectedWindowTaskList = computed(() =>
        windowTaskList.value.filter(winTask => winTask.selected
            || winTask?.fan?.selected || winTask?.blower?.selected
        )
    )

    // --- 控制动作 (对接后端 API / Mqtt) ---
    const controlDevice = async (houseIndex: number, ccIndex: number, type: 'window' | 'fan' | 'blower' | 'switch', id: number, action: number) => {
        console.log(`发送指令: houseIndex-${houseIndex} 设备类型[${type}], 设备ID[${id}], 动作[${action}]`)
        try {
            let result = await http.post('/api/dev/control', {
                house_index: houseIndex,
                cc_index: ccIndex,
                dev_id: id,
                action: action
            });
            ElMessage.success(result.data.message)
            // console.log('result ', result)
        } catch (err) {
            // alert('操作失败: '+err);
        }
    }

    return {
        loading, switchAddress,
        // windowStateList, acStateList,
        // windowTaskList, acTaskList,
        // selectedAcList, selectedWindowTaskList,
        cabinList, initWebSocket,
        initDeviceConfig, updateStatus, controlDevice
    }
})
