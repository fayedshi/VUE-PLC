<template>
  <div class="report-container">
    <!-- 1. 顶部查询工具栏 -->
    <div class="search-bar">
      <div class="bar-left">
        <HouseSelect v-model="selectedHouseCode" />
        <div class="search-item">
          <label>选择时间：</label>
          <input type="datetime-local" v-model="searchQuery.dateTime" class="input-date" />
        </div>
        <button class="btn-search" :disabled="isLoading" @click="handleSearch">
          {{ isLoading ? '查询中...' : '🔍 查询' }}
        </button>
        <button class="btn-reset" :disabled="isLoading" @click="resetSearch">
          🔄 恢复最新数据
        </button>
        <span class="detect-time">检测时间：<strong>{{ localTime || '--' }}</strong></span>
      </div>
    </div>

    <!-- 2. 主内容区：纯 2.5D 仓库立体视图 -->
    <div class="main-content">
      <div v-if="isLoading" class="loading-overlay">
        <p>正在读取 PLC 温度数据，请稍候...</p>
      </div>

      <!-- Three.js 2.5D 画布容器 -->
      <div ref="canvasContainer" class="canvas-container"></div>

      <!-- 左侧悬浮统计卡片 -->
      <div class="hud-panel left-panel" v-if="hasData">
        <h3>🌡️💧 全仓温湿度极值统计</h3>
        <div class="stat-grid">
          <div class="stat-card">
            <span class="layer-name">表层：</span>
            <div class="stat-vals">
              <span class="max">高: {{ formatTemp(stats.surface.maxTemp / 10, '℃') }} / {{
                formatTemp(stats.surface.maxHumid / 10, '%') }}</span>
              <span class="min">低: {{ formatTemp(stats.surface.minTemp / 10, '℃') }} / {{
                formatTemp(stats.surface.minHumid / 10, '%') }}</span>
            </div>
          </div>
          <div class="stat-card">
            <span class="layer-name">中上层：</span>
            <div class="stat-vals">
              <span class="max">高: {{ formatTemp(stats.midUpper.maxTemp / 10, '℃') }} / {{
                formatTemp(stats.midUpper.maxHumid / 10, '%') }}</span>
              <span class="min">低: {{ formatTemp(stats.midUpper.minTemp / 10, '℃') }} / {{
                formatTemp(stats.midUpper.minHumid / 10, '%') }}</span>
            </div>
          </div>
          <div class="stat-card">
            <span class="layer-name">中下层：</span>
            <div class="stat-vals">
              <span class="max">高: {{ formatTemp(stats.midLower.maxTemp / 10, '℃') }} / {{
                formatTemp(stats.midLower.maxHumid / 10, '%') }}</span>
              <span class="min">低: {{ formatTemp(stats.midLower.minTemp / 10, '℃') }} / {{
                formatTemp(stats.midLower.minHumid / 10, '%') }}</span>
            </div>
          </div>
          <div class="stat-card">
            <span class="layer-name">底层：</span>
            <div class="stat-vals">
              <span class="max">高: {{ formatTemp(stats.bottom.maxTemp / 10, '℃') }} / {{
                formatTemp(stats.bottom.maxHumid / 10, '%') }}</span>
              <span class="min">低: {{ formatTemp(stats.bottom.minTemp / 10, '℃') }} / {{
                formatTemp(stats.bottom.minHumid / 10, '%') }}</span>
            </div>
          </div>
        </div>


        <div class="legend-box">
          <div class="legend-item"><span class="dot high"></span> 高温预警 (>35℃)</div>
          <div class="legend-item"><span class="dot normal"></span> 正常温度 (5~35℃)</div>
          <div class="legend-item"><span class="dot low"></span> 低温警示 5℃</div>
          <p class="tip-text">💡 操作提示：左键拖拽平移，滚轮缩放查看各层温度卡片。</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import axios from 'axios'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import HouseSelect from '../../components/HouseSelect.vue'
import http from '../../../api/http.js'

// ==================== 业务状态 ====================
const isLoading = ref(false)
const localTime = ref('')
const selectedHouseCode = ref('001')
const searchQuery = ref({ dateTime: '' })
const hasData = ref(false)

const createInitialStats = () => ({
  // surface: { minTemp: 1000, maxTemp: -50, minHumid: 1000, maxHumid: -50 },
  // midUpper: { minTemp: 1000, maxTemp: -50, minHumid: 1000, maxHumid: -50 },
  // midLower: { minTemp: 1000, maxTemp: -50, minHumid: 1000, maxHumid: -50 },
  // bottom: { minTemp: 1000, maxTemp: -50, minHumid: 1000, maxHumid: -50 }

  // const currentStats = {
  surface: { minTemp: Infinity, maxTemp: -Infinity, minHumid: Infinity, maxHumid: -Infinity },
  midUpper: { minTemp: Infinity, maxTemp: -Infinity, minHumid: Infinity, maxHumid: -Infinity },
  midLower: { minTemp: Infinity, maxTemp: -Infinity, minHumid: Infinity, maxHumid: -Infinity },
  bottom: { minTemp: Infinity, maxTemp: -Infinity, minHumid: Infinity, maxHumid: -Infinity }
  // }

})
const stats = ref(createInitialStats())

// ==================== 纯原生 Three.js 变量 ====================
const canvasContainer = ref(null)
let scene = null
let camera = null
let renderer = null
let controls = null
let animationId = null
let cableGroup = null

// 电缆立柱共享几何体与材质 顶部半径 0.14、底部半径 0.14、高度 12、圆周分段 8 的圆柱体
const sharedRodGeo = new THREE.CylinderGeometry(0.14, 0.14, 12, 8)
const sharedRodMat = new THREE.MeshBasicMaterial({ color: 0x475569 })
const busLineMat = new THREE.MeshStandardMaterial({ color: 0x475569 });
// 绘制圆角矩形辅助函数
const drawRoundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// 生成电缆顶部编号小牌
const createIdCardSprite = (text) => {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 48
  const ctx = canvas.getContext('2d')

  drawRoundRect(ctx, 4, 4, 120, 40, 8)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.95)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#64748b'
  ctx.stroke()

  ctx.font = '300 30px sans-serif'
  ctx.fillStyle = '#f8fafc'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 25)

  const texture = new THREE.CanvasTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(2.4, 0.9, 1)
  return sprite
}

// 生成测温点小卡片（直接替代原来的小球）
const createTempCardSprite = (flag, cardVal, isHigh, isLow) => {
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 54
  const ctx = canvas.getContext('2d')

  // 根据温度状态设置卡片背景色、边框色与文字色
  let bgColor = flag == 'temp' ? 'rgba(251, 146, 60, 0.9)' : 'rgba(52, 211, 153, 0.9)'
  let borderColor = '#10b981'
  let textColor = '#000000'

  if (flag == 'temp') {
    if (isHigh) {
      bgColor = 'rgba(185, 28, 28, 0.95)' // 高温红底
      borderColor = '#fca5a5'
      textColor = '#ffffff'
    } else if (isLow) {
      bgColor = 'rgba(3, 105, 161, 0.95)' // 低温蓝底
      borderColor = '#7dd3fc'
      textColor = '#ffffff'
    }
  }

  drawRoundRect(ctx, 4, 4, 152, 46, 10)
  ctx.fillStyle = bgColor
  ctx.fill()
  ctx.strokeStyle = borderColor
  ctx.lineWidth = 3
  ctx.stroke()

  ctx.font = '35px arial'
  ctx.fillStyle = textColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let tag = flag == 'temp' ? '℃' : '%'
  ctx.fillText(`${cardVal.toFixed(1)}${tag}`, 80, 28)

  const texture = new THREE.CanvasTexture(canvas)
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false })
  const sprite = new THREE.Sprite(material)
  // 高温卡片稍微放大一点更醒目
  const scaleFactor = isHigh ? 1.15 : 1.0
  sprite.scale.set(3.2 * scaleFactor, 1.08 * scaleFactor, 1)
  return sprite
}

// ==================== 1. 初始化 2.5D 场景 ====================
const init25DScene = () => {
  const container = canvasContainer.value
  console.log('canvasContainer', container)
  if (!container) return

  const width = container.clientWidth || window.innerWidth
  const height = container.clientHeight || window.innerHeight - 60

  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0b1120)

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.8); // 环境光
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1); // 平行光
  dirLight.position.set(10, 20, 10);
  scene.add(dirLight);

  const aspect = width / height
  const frustumSize = 62
  camera = new THREE.OrthographicCamera(
    (frustumSize * aspect) / -2,
    (frustumSize * aspect) / 2,
    frustumSize / 2,
    frustumSize / -2,
    0.1,
    1000
  )
  camera.position.set(13, 70, 58)
  camera.lookAt(0, 0, 0)

  renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setSize(width, height)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  container.appendChild(renderer.domElement)

  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.enableRotate = true
  controls.screenSpacePanning = true
  controls.minZoom = 0.8
  controls.maxZoom = 2.5

  // 仓库地板与外框线
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(76, 0.6, 56),
    new THREE.MeshBasicMaterial({ color: 0x162030 })
  )
  floorMesh.position.y = -0.3
  scene.add(floorMesh)

  // const gridHelper = new THREE.GridHelper(74, 18, 0x1e3a8a, 0x1e293b)
  // gridHelper.position.y = 0.02
  // scene.add(gridHelper)

  const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(76, 15, 56))
  const wireFrame = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.35 })
  )
  wireFrame.position.y = 7.5
  scene.add(wireFrame)

  cableGroup = new THREE.Group()
  scene.add(cableGroup)
  // scene.position.x += 7
  window.addEventListener('resize', onWindowResize)

  const animate = () => {
    animationId = requestAnimationFrame(animate)
    controls.update()
    renderer.render(scene, camera)
  }
  animate()
}

// ==================== 2. 绘制 35 根电缆 + 140 张温度小卡片 ====================
const renderCablesIn25D = (cache) => {
  if (!scene || !cableGroup) return

  // 安全清理旧卡片贴图内存
  for (let i = cableGroup.children.length - 1; i >= 0; i--) {
    const obj = cableGroup.children[i]
    if (obj && obj.isSprite && obj.material) {
      if (obj.material.map) obj.material.map.dispose()
      obj.material.dispose()
    }
  }
  cableGroup.clear()

  if (!cache || Object.keys(cache).length === 0) {
    hasData.value = false
    return
  }

  hasData.value = true
  const cols = 7
  const rows = 5
  const spacingX = 10.0
  const spacingZ = 10.0
  const startX = -((cols - 1) * spacingX) / 2
  const startZ = -((rows - 1) * spacingZ) / 2

  // 4 个测温层高度（适当拉开垂直距离，让小卡片上下不遮挡）
  // const layerHeights = [12, 11, 10, 9]

  let startCol = null, endCol = null
  const offSetHeight = 5;
  for (let cableIdx = 0; cableIdx < 35; cableIdx++) {
    const col = cableIdx % cols
    const row = Math.floor(cableIdx / cols)
    const posX = startX + col * spacingX
    const posZ = startZ + row * spacingZ

    // 1. 垂直电缆立柱
    const rodMesh = new THREE.Mesh(sharedRodGeo, sharedRodMat)
    const rodHeight = rodMesh.geometry.parameters.height
    rodMesh.position.set(posX, rodHeight / 2, posZ)
    rodMesh.position.y += offSetHeight // 离地悬空高度
    cableGroup.add(rodMesh)

    if (col == 0) {
      startCol = new THREE.Vector3(posX, rodHeight + offSetHeight, posZ);
    } else if (col == cols - 1) {
      endCol = new THREE.Vector3(posX, rodHeight + offSetHeight, posZ);
      const cylinder = createCylinderBetweenPoints(startCol, endCol, 0.2, busLineMat)
      cableGroup.add(cylinder)
    }

    // 2. 顶部电缆编号卡片
    const idCard = createIdCardSprite(`#${cableIdx + 1}`)
    idCard.position.set(posX, rodHeight + 4.5, posZ)
    cableGroup.add(idCard)
    let cardHeight = rodHeight + 1
    // 3. 直接在 4 个测温点位置挂载温度小卡片
    for (let layer = 0; layer < 4; layer++) {
      const rawVal = cache[`temp${cableIdx * 4 + layer}`]
      const rawHumid = cache[`humid${cableIdx * 4 + layer}`]
      if (rawVal === undefined || isNaN(rawVal)) continue

      const tempVal = Number(rawVal) / 10
      const humidVal = Number(rawHumid) / 10
      const isHigh = tempVal > 35.0
      const isLow = tempVal < 5.0
      cardHeight = cardHeight - 1.6
      const tempCard = createTempCardSprite('temp', tempVal, isHigh, isLow)
      tempCard.position.set(posX - 1.9, cardHeight, posZ)
      // const humidCard = tempCard.clone()
      const humidCard = createTempCardSprite('humid', humidVal, isHigh, isLow)
      humidCard.position.set(posX + 1.9, cardHeight, posZ)
      // humidCard.position.x += 3.9
      cableGroup.add(tempCard, humidCard)
    }
  }
}
/**
 * 创建一个连接 pointA 和 pointB 的圆柱体（Rod）
 * @param {THREE.Vector3} pointA 起点坐标
 * @param {THREE.Vector3} pointB 终点坐标
 * @param {number} radius 圆柱体半径
 * @param {THREE.Material} material 材质
 * @returns {THREE.Mesh} 圆柱体网格对象
 */
function createCylinderBetweenPoints(pointA, pointB, radius, material) {
  // 1. 计算方向向量与两点间的距离（即圆柱体的高度）
  const direction = new THREE.Vector3().subVectors(pointB, pointA);
  const length = direction.length();

  // 2. 创建圆柱体几何体与网格
  // 注意：这里高度直接设为两点间的距离 length
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 16);
  const cylinder = new THREE.Mesh(geometry, material);

  // 3. 将圆柱体移动到两点的中点位置
  const midPoint = new THREE.Vector3().addVectors(pointA, pointB).multiplyScalar(0.5);
  cylinder.position.copy(midPoint);

  // 4. 计算旋转：将圆柱体默认的 Y 轴朝向 (0, 1, 0) 对齐到目标方向向量
  const upVector = new THREE.Vector3(0, 1, 0);
  // quaternion.setFromUnitVectors 需要传入单位向量，所以 direction 要先 normalize()
  cylinder.quaternion.setFromUnitVectors(upVector, direction.clone().normalize());

  return cylinder;
}




const onWindowResize = () => {
  if (!canvasContainer.value || !renderer || !camera) return
  const width = canvasContainer.value.clientWidth
  const height = canvasContainer.value.clientHeight
  if (width === 0 || height === 0) return
  const aspect = width / height
  const frustumSize = 62
  camera.left = (frustumSize * aspect) / -2
  camera.right = (frustumSize * aspect) / 2
  camera.top = frustumSize / 2
  camera.bottom = frustumSize / -2
  camera.updateProjectionMatrix()
  renderer.setSize(width, height)
}
// ==================== 数据请求与极值统计 ====================
const fetchTemperatureData = async (formattedTime = '') => {
  isLoading.value = true
  try {
    const response = await http.get('http-api/api/tempreport', {
      params: {
        input_time: formattedTime,
        house_code: selectedHouseCode.value
      }
    })
    const data = response.data || {}
    // const data = {
    //   'temp0': 138, 'temp1': 130, 'temp2': 130, 'temp3': 126, 'temp4': 136, 'temp5': 129, 'temp6': 128, 'temp7': 126, 'temp8': 133, 'temp9': 130, 'temp10': 129, 'temp11': 126, 'temp12': 134, 'temp13': 128, 'temp14': 127, 'temp15': 126, 'temp16': 135, 'temp17': 130, 'temp18': 127, 'temp19': 129, 'temp20': 134, 'temp21': 126, 'temp22': 123, 'temp23': 121, 'temp24': 137, 'temp25': 129, 'temp26': 123, 'temp27': 122, 'temp28': 132, 'temp29': 130, 'temp30': 123, 'temp31': 121, 'temp32': 135, 'temp33': 131, 'temp34': 129, 'temp35': 128, 'temp36': 138, 'temp37': 130, 'temp38': 125, 'temp39': 122, 'temp40': 134, 'temp41': 126, 'temp42': 122, 'temp43': 115, 'temp44': 134, 'temp45': 131, 'temp46': 124, 'temp47': 121, 'temp48': 133, 'temp49': 132, 'temp50': 132, 'temp51': 131, 'temp52': 133, 'temp53': 129, 'temp54': 122, 'temp55': 117, 'temp56': 130, 'temp57': 130, 'temp58': 123, 'temp59': 122, 'temp60': 132, 'temp61': 129, 'temp62': 129, 'temp63': 127, 'temp64': 134, 'temp65': 134, 'temp66': 133, 'temp67': 132, 'temp68': 133, 'temp69': 135, 'temp70': 132, 'temp71': 131, 'temp72': 132, 'temp73': 126, 'temp74': 126, 'temp75': 122, 'temp76': 132, 'temp77': 128, 'temp78': 122, 'temp79': 115, 'temp80': 132, 'temp81': 125, 'temp82': 124, 'temp83': 118, 'temp84': 131, 'temp85': 129, 'temp86': 124, 'temp87': 120, 'temp88': 131, 'temp89': 129, 'temp90': 121, 'temp91': 122, 'temp92': 129, 'temp93': 125, 'temp94': 123, 'temp95': 124, 'temp96': 136, 'temp97': 129, 'temp98': 122, 'temp99': 124, 'temp100': 137, 'temp101': 129, 'temp102': 123, 'temp103': 121, 'temp104': 135, 'temp105': 127, 'temp106': 124, 'temp107': 126, 'temp108': 136, 'temp109': 129, 'temp110': 123, 'temp111': 122, 'temp112': 134, 'temp113': 130, 'temp114': 123, 'temp115': 123, 'temp116': 138, 'temp117': 128, 'temp118': 122, 'temp119': 124, 'temp120': 137, 'temp121': 129, 'temp122': 128, 'temp123': 123, 'temp124': 134, 'temp125': 127, 'temp126': 126, 'temp127': 130, 'temp128': 133, 'temp129': 129, 'temp130': 127, 'temp131': 139, 'temp132': 135, 'temp133': 128, 'temp134': 132, 'temp135': 131, 'temp136': 135, 'temp137': 128, 'temp138': 129, 'temp139': 127,
    //   'humid0': 778, 'humid1': 760, 'humid2': 130, 'humid3': 126, 'humid4': 136, 'humid5': 129, 'humid6': 128, 'humid7': 126, 'humid8': 133, 'humid9': 130, 'humid10': 129, 'humid11': 126, 'humid12': 134, 'humid13': 128, 'humid14': 127, 'humid15': 126, 'humid16': 135, 'humid17': 130, 'humid18': 127, 'humid19': 129, 'humid20': 134, 'humid21': 126, 'humid22': 123, 'humid23': 121, 'humid24': 137, 'humid25': 129, 'humid26': 123, 'humid27': 122, 'humid28': 132, 'humid29': 130, 'humid30': 123, 'humid31': 121, 'humid32': 135, 'humid33': 131, 'humid34': 129, 'humid35': 128, 'humid36': 138, 'humid37': 130, 'humid38': 125, 'humid39': 122, 'humid40': 134, 'humid41': 126, 'humid42': 122, 'humid43': 115, 'humid44': 134, 'humid45': 131, 'humid46': 124, 'humid47': 121, 'humid48': 133, 'humid49': 132, 'humid50': 132, 'humid51': 131, 'humid52': 133, 'humid53': 129, 'humid54': 122, 'humid55': 117, 'humid56': 130, 'humid57': 130, 'humid58': 123, 'humid59': 122, 'humid60': 132, 'humid61': 129, 'humid62': 129, 'humid63': 127, 'humid64': 134, 'humid65': 134, 'humid66': 133, 'humid67': 132, 'humid68': 133, 'humid69': 135, 'humid70': 132, 'humid71': 131, 'humid72': 132, 'humid73': 126, 'humid74': 126, 'humid75': 122, 'humid76': 132, 'humid77': 128, 'humid78': 122, 'humid79': 115, 'humid80': 132, 'humid81': 125, 'humid82': 124, 'humid83': 118, 'humid84': 131, 'humid85': 129, 'humid86': 124, 'humid87': 120, 'humid88': 131, 'humid89': 129, 'humid90': 121, 'humid91': 122, 'humid92': 129, 'humid93': 125, 'humid94': 123, 'humid95': 124, 'humid96': 136, 'humid97': 129, 'humid98': 122, 'humid99': 124, 'humid100': 137, 'humid101': 129, 'humid102': 123, 'humid103': 121, 'humid104': 135, 'humid105': 127, 'humid106': 124, 'humid107': 126, 'humid108': 136, 'humid109': 129, 'humid110': 123, 'humid111': 122, 'humid112': 134, 'humid113': 130, 'humid114': 123, 'humid115': 123, 'humid116': 138, 'humid117': 128, 'humid118': 122, 'humid119': 124, 'humid120': 137, 'humid121': 129, 'humid122': 128, 'humid123': 123, 'humid124': 134, 'humid125': 127, 'humid126': 126, 'humid127': 130, 'humid128': 133, 'humid129': 129, 'humid130': 127, 'humid131': 139, 'humid132': 135, 'humid133': 128, 'humid134': 132, 'humid135': 131, 'humid136': 135, 'humid137': 128, 'humid138': 129, 'humid139': 127,
    //   'timestamp': '2026-12-09T06:47:23.263123Z'
    // }
    if (data['timestamp']) {
      localTime.value = (new Date(data['timestamp'].replace(' ', 'T'))).toLocaleString("zh-CN", { hour12: false })
      console.log('date time,', data['timestamp'], 'local time', localTime.value)
    }
    const currentStats = createInitialStats()
    for (let i = 0; i < 140; i++) {
      const tempCell = data[`temp${i}`]
      const humidCell = data[`humid${i}`]

      const isTempValid = tempCell !== undefined && tempCell !== null && !isNaN(tempCell)
      const isHumidValid = humidCell !== undefined && humidCell !== null && !isNaN(humidCell)

      // 如果当前点位的温度和湿度都无效，再跳过
      if (!isTempValid && !isHumidValid) continue

      const mod = i % 4
      if (mod === 0) {
        if (isTempValid) {
          currentStats.surface.minTemp = Math.min(currentStats.surface.minTemp, tempCell)
          currentStats.surface.maxTemp = Math.max(currentStats.surface.maxTemp, tempCell)
        }
        if (isHumidValid) {
          currentStats.surface.minHumid = Math.min(currentStats.surface.minHumid, humidCell)
          currentStats.surface.maxHumid = Math.max(currentStats.surface.maxHumid, humidCell)
        }
      } else if (mod === 1) {
        if (isTempValid) {
          currentStats.midUpper.minTemp = Math.min(currentStats.midUpper.minTemp, tempCell)
          currentStats.midUpper.maxTemp = Math.max(currentStats.midUpper.maxTemp, tempCell)
        }
        if (isHumidValid) {
          currentStats.midUpper.minHumid = Math.min(currentStats.midUpper.minHumid, humidCell)
          currentStats.midUpper.maxHumid = Math.max(currentStats.midUpper.maxHumid, humidCell)
        }
      } else if (mod === 2) {
        if (isTempValid) {
          currentStats.midLower.minTemp = Math.min(currentStats.midLower.minTemp, tempCell)
          currentStats.midLower.maxTemp = Math.max(currentStats.midLower.maxTemp, tempCell)
        }
        if (isHumidValid) {
          currentStats.midLower.minHumid = Math.min(currentStats.midLower.minHumid, humidCell)
          currentStats.midLower.maxHumid = Math.max(currentStats.midLower.maxHumid, humidCell)
        }
      } else if (mod === 3) {
        if (isTempValid) {
          currentStats.bottom.minTemp = Math.min(currentStats.bottom.minTemp, tempCell)
          currentStats.bottom.maxTemp = Math.max(currentStats.bottom.maxTemp, tempCell)
        }
        if (isHumidValid) {
          currentStats.bottom.minHumid = Math.min(currentStats.bottom.minHumid, humidCell)
          currentStats.bottom.maxHumid = Math.max(currentStats.bottom.maxHumid, humidCell)
        }
      }
    }

    stats.value = currentStats
    renderCablesIn25D(data)
  } catch (err) {
    console.error('获取数据异常:', err)
  } finally {
    isLoading.value = false
  }
}
watch(selectedHouseCode, () => {
  // clearScene()
  // init25DScene()
  fetchTemperatureData(searchQuery.value.dateTime)
})
const handleSearch = () => {
  if (!searchQuery.value.dateTime) {
    alert('请先选择要查询的日期和具体时间！')
    return
  }
  fetchTemperatureData(searchQuery.value.dateTime)
}
const resetSearch = () => {
  searchQuery.value.dateTime = ''
  fetchTemperatureData()
}
const formatTemp = (val, sign) => {
  return val !== undefined && val !== null && !isNaN(val) ? `${Number(val).toFixed(1)}` + sign : '--'
}
onMounted(() => {
  init25DScene()
  fetchTemperatureData()
  // // ================= 使用示例 =================
  // const p1 = new THREE.Vector3(-10, 5, 0);
  // const p2 = new THREE.Vector3(15, -5, 10);
  // const mat = new THREE.MeshStandardMaterial({ color: 0xffff00 });

  // const rod = createCylinderBetweenPoints(p1, p2, 1.5, mat);
  // scene.add(rod);
})


const clearScene = () => {
  // 1. 停止动画循环
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null
  }

  // 2. 销毁控制器与事件监听
  if (controls) {
    controls.dispose();
  }
  window.removeEventListener('resize', onWindowResize);

  // 3. 遍历释放场景内的几何体、材质和纹理
  if (scene) {
    scene.traverse((object) => {
      if (object.geometry) {
        object.geometry.dispose();
      }
      if (object.material) {
        if (Array.isArray(object.material)) {
          object.material.forEach((material) => cleanMaterial(material));
        } else {
          cleanMaterial(object.material);
        }
      }
    });
    scene.clear();
  }

  // 4. 释放渲染器与 WebGL 上下文
  if (renderer) {
    if (renderer.domElement && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement)
    }
    renderer.dispose()
    renderer = null
  }

  // 5. 置空引用，协助垃圾回收 (GC)
  scene = null;
  camera = null;
  controls = null;
  cableGroup = null
};

// 辅助函数：清理材质及其包含的纹理贴图
const cleanMaterial = (material) => {
  material.dispose();
  for (const key of Object.keys(material)) {
    const value = material[key];
    if (value && typeof value === 'object' && 'minFilter' in value) {
      value.dispose(); // 释放 Texture
    }
  }
};

onBeforeUnmount(() => {
  clearScene();
});

</script>

<style scoped>
.report-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background-color: #0b1120;
  color: #e2e8f0;
  overflow: hidden;
}

.search-bar {
  display: flex;
  align-items: center;
  padding: 12px 20px;
  background-color: #1e293b;
  border-bottom: 1px solid #334155;
  z-index: 10;
}

.bar-left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.input-date {
  padding: 6px 10px;
  border-radius: 4px;
  border: 1px solid #475569;
  background: #0f172a;
  color: #fff;
}

button {
  padding: 6px 14px;
  border-radius: 4px;
  border: none;
  cursor: pointer;
  font-weight: 500;
}

.btn-search {
  background: #3b82f6;
  color: #fff;
}

.btn-reset {
  background: #475569;
  color: #fff;
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.main-content {
  position: relative;
  flex: 1;
  width: 100%;
  overflow: hidden;
}

.loading-overlay {
  position: absolute;
  inset: 0;
  background: rgba(166, 170, 180, 0.8);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  z-index: 100;
}

.canvas-container {
  width: 100%;
  height: 100%;
  position: relative;
}

.hud-panel.left-panel {
  position: absolute;
  top: 20px;
  left: 20px;
  width: 166px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid #334155;
  border-radius: 8px;
  padding: 16px;
  z-index: 20;
}

.hud-panel h3 {
  margin: 0 0 12px 0;
  font-size: 15px;
  color: #38bdf8;
}

.stat-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stat-card {
  background: rgba(30, 41, 59, 0.7);
  padding: 8px 6px;
  border-radius: 6px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
}

.stat-vals {
  display: flex;
  flex-direction: column;
  text-align: left;
  font-size: 12px;
}

.stat-vals.max {
  color: #f87171;
}

.stat-vals.min {
  color: #38bdf8;
}

.legend-box {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px solid #334155;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}

.dot.high {
  background: #ef4444;
  box-shadow: 0 0 6px #ef4444;
}

.dot.normal {
  background: rgb(251, 146, 60);
}

.dot.low {
  background: #38bdf8;
}

.tip-text {
  margin-top: 10px;
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.4;
}
</style>