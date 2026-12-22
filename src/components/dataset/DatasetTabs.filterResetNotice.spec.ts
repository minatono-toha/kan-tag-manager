import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import DatasetTabs from './DatasetTabs.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useDatasetStore } from '@/stores/datasetStore'
import { useUiStore } from '@/stores/uiStore'
import { resetDBConnection, getPreference } from '@/utils/indexedDB'

// 絞り込み中にデータセットのタブを押したときの確認(「今後表示しない」付き)。

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 5))
  }
}

const setup = async () => {
  const store = useDatasetStore()
  await store.loadDatasets()
  const firstId = store.activeDatasetId!
  const secondId = await store.addDataset('B')
  const wrapper = mount(DatasetTabs, { attachTo: document.body })
  await settle()
  const switchSpy = vi.spyOn(store, 'switchDataset')
  const clickTab = async (name: string) => {
    const tab = wrapper.findAll('.tab-item').find((t) => t.text().includes(name))!
    await tab.trigger('click')
    await settle()
  }
  const dialog = () => wrapper.findComponent(BaseDialog)
  return { store, firstId, secondId, wrapper, switchSpy, clickTab, dialog }
}

beforeEach(async () => {
  await resetDBConnection()
  globalThis.indexedDB = new IDBFactory()
  setActivePinia(createPinia())
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('DatasetTabs: 切替で絞り込みが解除されることの確認', () => {
  it('絞り込みが無ければ確認なしで切り替える', async () => {
    const { switchSpy, clickTab, dialog, secondId } = await setup()
    await clickTab('B')
    expect(dialog().props('show')).toBe(false)
    expect(switchSpy).toHaveBeenCalledWith(secondId)
  })

  it('絞り込み中は確認を出し、キャンセルなら切り替えない', async () => {
    const { switchSpy, clickTab, dialog } = await setup()
    useUiStore().tableFilterActive = true
    await clickTab('B')
    expect(dialog().props('show')).toBe(true)
    expect(switchSpy).not.toHaveBeenCalled()

    dialog().vm.$emit('cancel')
    await settle()
    expect(dialog().props('show')).toBe(false)
    expect(switchSpy).not.toHaveBeenCalled()
  })

  it('「今後表示しない」にして切り替えると保存し、次からは確認なしで切り替える', async () => {
    const { store, switchSpy, clickTab, dialog, firstId, secondId } = await setup()
    useUiStore().tableFilterActive = true
    await clickTab('B')
    // ダイアログは body に Teleport される
    const checkbox = document.querySelector<HTMLInputElement>('.filter-reset-suppress input')!
    checkbox.checked = true
    checkbox.dispatchEvent(new Event('change'))
    dialog().vm.$emit('confirm')
    await settle()
    expect(switchSpy).toHaveBeenLastCalledWith(secondId)
    expect(store.activeDatasetId).toBe(secondId)
    expect(await getPreference('suppressFilterResetNotice')).toBe(true)

    useUiStore().tableFilterActive = true
    const tabName = store.datasets.find((d) => d.id === firstId)!.name
    await clickTab(tabName)
    expect(dialog().props('show')).toBe(false)
    expect(switchSpy).toHaveBeenLastCalledWith(firstId)
  })

  it('チェックせずに切り替えたら設定は保存しない', async () => {
    const { clickTab, dialog } = await setup()
    useUiStore().tableFilterActive = true
    await clickTab('B')
    dialog().vm.$emit('confirm')
    await settle()
    expect(await getPreference('suppressFilterResetNotice')).toBeUndefined()
  })
})
