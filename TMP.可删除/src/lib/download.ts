/** 触发浏览器下载。导出备份与 CSV 都走这里（PRD §6.6.2） */
export function downloadText(
  filename: string,
  content: string,
  mime = 'application/json;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 给浏览器一点时间把 blob 读完再释放
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** 读取用户选择的文件文本 */
export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(new Error('读取文件失败'))
    reader.readAsText(file, 'utf-8')
  })
}
