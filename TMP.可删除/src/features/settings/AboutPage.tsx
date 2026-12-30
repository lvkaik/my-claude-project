import { SubPageHeader } from '../../components/ui'
import { APP_BUILD_DATE, APP_NAME, APP_VERSION, SCHEMA_VERSION } from '../../config'
import { useApp } from '../../store/app'
import '../../styles/settings.css'

/** 关于（PRD FR-07.7）：版本、隐私说明、匿名统计上报内容清单 */
export function AboutPage() {
  const statsEnabled = useApp((s) => s.settings.anonymousStatsEnabled)
  const eventCount = useApp((s) => s.usage.events.length)

  return (
    <>
      <SubPageHeader title="关于" />

      <div className="page">
        <div className="card prose">
          <h2>
            {APP_NAME} {APP_VERSION}
          </h2>
          <p>最后更新：{APP_BUILD_DATE} · 数据模型版本 {SCHEMA_VERSION}</p>

          <h2>隐私说明</h2>
          <p>
            本产品不收集任何数据，所有账本数据仅存储在您的设备本地。应用不会发起任何包含您账本内容的网络请求，
            没有账号体系，不注册、不登录、不推送、不展示广告。
          </p>
          <p>
            数据保存在浏览器的 IndexedDB 中。清理浏览器数据、卸载浏览器、使用无痕模式或更换手机，都可能导致账本丢失——
            请定期在「数据备份与恢复」中导出备份。
          </p>

          <h2>匿名统计</h2>
          <p>
            默认关闭，当前状态：<strong>{statsEnabled ? '已开启' : '已关闭'}</strong>
            {statsEnabled ? `（本机已记录 ${eventCount} 条聚合事件）` : ''}。
            开启后只记录下面这些聚合型事件，不含任何金额、备注、分类名称、日期等敏感字段：
          </p>
          <ul>
            <li>
              <code>app_launch</code>：平台、版本
            </li>
            <li>
              <code>record_open</code>：入口位置
            </li>
            <li>
              <code>record_saved</code>：耗时、点击次数、是否填写备注
            </li>
            <li>
              <code>record_edited</code> / <code>record_deleted</code>：是否撤销
            </li>
            <li>
              <code>budget_set</code>：是否首次设置
            </li>
            <li>
              <code>backup_exported</code>：导出格式
            </li>
          </ul>
          <p>
            当前版本没有统计服务器，因此即使开启，这些事件也只保存在本机，不会离开您的设备。
            关闭开关后立即停止记录。
          </p>
        </div>
      </div>
    </>
  )
}
