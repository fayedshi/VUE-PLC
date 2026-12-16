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


let controlMode = ref()

export const useWindowControlStore = defineStore('windowControl', () => {
    // --- 模拟解析 YAML 配置 ---

    const loading = ref(false)
    const switchIdList = ref([])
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

            // 初始化所有设备状态
            const cabins = config?.['PLC-Cabin-List']
            cabins.forEach(element => {
                buildWindowList(element)
                switchIdList.value.push(element?.['switch'])
            });

            console.log('cc list:', cabinList.value)
            console.log('switch list', switchIdList.value)

        } catch (error) {
            console.error('加载窗控配置失败:', error)
            ElMessage.error(`当前房屋[${houseIndex}]配置解析错误，请前往后台检查！`)
        } finally {
            loading.value = false
        }
    }

    const buildWindowList = ((config) => {
        let subConfig = config['window_fan_mapping']
        let fanWinLocList = subConfig?.['fan_win_loc']
        let fanWindowRange = subConfig?.['window_src']
        // if (subConfig) {
        //     delete subConfig.window_src
        // }
        console.log('fanWinSrcIdRange:', fanWindowRange)
        // const windowStateList = []
        // let windowRange = config['window'] || []
        // const windowStateList = reactive<Record<number, WindowState>>({})
        // const fanStart = subConfig['fan_start']
        // const valveList = subConfig['valve_list']
        // let i = 0, j = 0, valveIndex = 0;
        // for (let winId = windowRange[0]; winId <= windowRange[1]; winId++, i++) {
        //     windowStateList[winId] = { id: winId, status: -1, index: i, fan: null, valve: null }
        //     if (winId == winSrcIds[j]) {
        //         windowStateList[winId]['fan'] = { id: fanStart + j, index: j, status: -1 }
        //         if (valveList[j] != -1) {
        //             windowStateList[winId]['valve'] = { id: valveList[j], index: valveIndex++, status: -1 }
        //         }
        //         j++
        //     }
        // }

        let simpleWindowRange = config['simple_window'] || []
        const simpleWindowList = reactive([])
        const windowStateList = reactive([])

        let fanIdx = 0, valveIndex = 0;
        // merge simple windows
        let globalWinIdx = 0
        for (let simpleId = simpleWindowRange[0]; simpleId <= simpleWindowRange[1]; simpleId++, globalWinIdx++) {
            simpleWindowList.push({ id: simpleId, status: -1, index: globalWinIdx, fan: null, valve: null })
        }

        // build mapping for fanwindow and valve
        console.log('fanWinLocList,', fanWinLocList)
        if (fanWindowRange) {
            const fanStart = subConfig['fan_start']
            const valveList = subConfig['valve_list']
            for (let fanWinId = fanWindowRange[0], j = 0; fanWinId <= fanWindowRange[1]; fanWinId++, j++) {
                // fanWindowRange.forEach((fanWinId) => {
                const fanWindow = { id: fanWinId, status: -1, index: globalWinIdx++, fan: null, valve: null }
                // console.log('adding to final array: ', fanWindow)
                // if (winId == fanWinSrcIds[j]) {
                fanWindow['fan'] = { id: fanStart + fanIdx, index: fanIdx, status: -1 }
                if (valveList[fanIdx] != -1) {
                    fanWindow['valve'] = { id: valveList[fanIdx], index: valveIndex++, status: -1 }
                }
                fanIdx++
                // allocate fan-window to resepective location
                windowStateList[fanWinLocList[j]] = fanWindow
            }
        }

        console.log('simple winds:', simpleWindowList, ' winidx: ', globalWinIdx)
        let simpleIdx = 0
        for (let i = 0; i < globalWinIdx; i++) {
            if (!windowStateList[i]) {
                windowStateList[i] = simpleWindowList[simpleIdx++]
            }
        };
        console.log('windowStateList', windowStateList)
        cabinList.value.push(windowStateList)
    })

    const cabinList = ref([])
    const resetData = () => {
        switchIdList.value = []
        cabinList.value = []
        // List.value = []
        console.log('已成功清空上一个房屋的数据缓存')
    }

    const updateStatus = (devStatesObj, ccIndex) => {
        controlMode.value = devStatesObj.switch[0]
        cabinList.value[ccIndex].forEach((winState) => {
            winState.status = devStatesObj.window[winState.index]
            if (winState.fan) {
                // if (winState.child instanceof FanState) {
                winState.fan.status = devStatesObj.fan[winState.fan.index]
            }
            if (winState.valve) {
                winState.valve.status = devStatesObj.valve[winState.valve.index]
            }
        })
    }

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
        loading, switchIdList,
        controlMode,
        cabinList,
        initDeviceConfig, updateStatus, controlDevice
    }
})
