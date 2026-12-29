import React, { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock, FolderSync, Laptop, Loader2, RefreshCw, XCircle } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { useClassStore } from '@/store/classStore'
import { useAuth } from '@/contexts/AuthContext'
import {
  authApi,
  storageRequestsApi,
  type StorageSwitchRequestRecord,
} from '@/lib/api'
import { setLocalStorageMode, requiresApprovalForModeSwitch } from '@/lib/storageMode'
import {
  collectFullLocalSnapshot,
  completeSwitchToCloudOnClient,
  executeApprovedSwitchToLocalPc,
} from '@/lib/storageMigration'
import { useVault } from '@/hooks/useVault'
import { vaultConnectFolder, vaultSyncNow, getActiveVaultHandle } from '@/lib/vault/vault'
import { downloadLocalBackup, sendTelegramBackupNow } from '@/lib/backup'
import {
  savePermanentTelegramConfig,
  savePermanentConfigToVaultHandle,
} from '@/lib/permanentConfig'
import { StorageModeSection } from './backup/StorageModeSection'
import { LocalDatabaseControlPanel } from './backup/LocalDatabaseControlPanel'
import { ProviderCloudControlPanel } from './backup/ProviderCloudControlPanel'
import { VPSServerControlPanel } from './backup/VPSServerControlPanel'
import { TelegramBackupSection } from './backup/TelegramBackupSection'
import { EmailBackupSection } from './backup/EmailBackupSection'
import { LocalBackupSection } from './backup/LocalBackupSection'
import { CloudPermissionModal } from '@/components/shared/CloudPermissionModal'

interface Props {
  isBn: boolean
  onBack: () => void
}

export const BackupStoragePanel: React.FC<Props> = ({ isBn, onBack }) => {
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const institution = useClassStore((s) => s.institution)
  const updateInstitution = useClassStore((s) => s.updateInstitution)
  const { user } = useAuth()
  const vault = useVault()

  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const [isBackingUp, setIsBackingUp] = useState(false)
  const [showPermissionModal, setShowPermissionModal] = useState(false)
  const [permissionDirection, setPermissionDirection] = useState<'to_cloud' | 'to_local'>('to_cloud')
  const [activeRequest, setActiveRequest] = useState<StorageSwitchRequestRecord | null>(null)
  const [latestRequest, setLatestRequest] = useState<StorageSwitchRequestRecord | null>(null)
  const [transferBusy, setTransferBusy] = useState(false)
  const [transferError, setTransferError] = useState<string | null>(null)
  const [freedStorageStats, setFreedStorageStats] = useState<{ bytes?: number; media?: number } | null>(null)
  const [lastBackupTime, setLastBackupTime] = useState<string>(() => {
    return localStorage.getItem('edutech_last_backup_time') || '10/24/2026, 9:54 PM'
  })

  const schoolSlug = sessionStorage.getItem('edutech_inst_slug') || 'edutech'
  const schoolName = institution?.name || 'SOMONNOY School'

  const isViewingSpecificInstitution =
    typeof sessionStorage !== 'undefined' && Boolean(sessionStorage.getItem('edutech_viewing_id'))
  const isSuperAdminAccount = user?.role === 'super_admin' && !isViewingSpecificInstitution

  const rawMode = isSuperAdminAccount
    ? 'cloud'
    : settings.storageSettings?.mode || institution?.storageMode || 'cloud'
  const storageMode: 'cloud' | 'local_computer' | 'local_server' =
    isSuperAdminAccount ? 'cloud' : (rawMode === 'local_computer' || rawMode === 'local_server' ? rawMode : 'cloud')
  const serverUrl = settings.storageSettings?.serverUrl || institution?.serverUrl || ''
  const folderName = settings.storageSettings?.folderName || institution?.folderName || ''

  const providerBytes =
    freedStorageStats !== null
      ? (freedStorageStats.bytes ?? 0)
      : ((institution as any)?.storageBytes ?? (user?.school as any)?.storageBytes ?? 0)
  const providerMediaCount =
    freedStorageStats !== null
      ? (freedStorageStats.media ?? 0)
      : ((institution as any)?.mediaCount ?? (user?.school as any)?.mediaCount ?? 0)

  const loadStorageRequestStatus = useCallback(async () => {
    if (isSuperAdminAccount || typeof storageRequestsApi?.getMine !== 'function') return
    try {
      const res = await storageRequestsApi.getMine(user?.schoolId || undefined)
      setActiveRequest(res.activeRequest || null)
      setLatestRequest(res.requests?.[0] || null)
      const latest = res.requests?.[0]
      if (
        res.storageMode === 'cloud' &&
        latest?.toMode === 'cloud' &&
        latest?.status === 'completed' &&
        storageMode === 'local_computer'
      ) {
        await completeSwitchToCloudOnClient(schoolSlug)
      }
    } catch {
      /* ignore in local/offline test environments */
    }
  }, [isSuperAdminAccount, user?.schoolId, storageMode, schoolSlug])

  useEffect(() => {
    void loadStorageRequestStatus()
  }, [loadStorageRequestStatus])

  const botToken = settings.telegramBackup?.botToken || ''
  const chatId = settings.telegramBackup?.chatId || ''
  const autoBackup = Boolean(settings.telegramBackup?.autoBackup)

  // Sync storage mode changes
  const syncStorage = async (
    newMode: 'cloud' | 'local_computer' | 'local_server',
    newUrl?: string,
    newFolder?: string
  ) => {
    // Super admin account can never switch to local computer or own VPS
    const effectiveMode: 'cloud' | 'local_computer' | 'local_server' =
      isSuperAdminAccount ? 'cloud' : newMode

    const finalUrl = newUrl !== undefined ? newUrl : serverUrl
    const finalFolder = newFolder !== undefined ? newFolder : folderName

    setLocalStorageMode(effectiveMode, finalUrl)
    if (institution) {
      updateInstitution({
        ...institution,
        storageMode: effectiveMode,
        serverUrl: finalUrl,
        folderName: finalFolder,
      })
    }

    const targetId =
      user?.schoolId ||
      (typeof sessionStorage !== 'undefined'
        ? sessionStorage.getItem('edutech_viewing_id') || sessionStorage.getItem('edutech_inst_slug')
        : null)

    if (targetId) {
      try {
        await authApi.updateSchool(targetId, {
          storageMode: effectiveMode,
          serverUrl: finalUrl,
          folderName: finalFolder,
        })
      } catch {
        /* ignore server error in offline/local */
      }
    }

    setSavedNotice(
      isBn
        ? 'স্টোরেজ সেটিংস সফলভাবে আপডেট হয়েছে'
        : 'Storage settings successfully updated'
    )
    setTimeout(() => setSavedNotice(null), 3000)
  }

  const openSwitchModal = (direction: 'to_cloud' | 'to_local') => {
    setPermissionDirection(direction)
    setShowPermissionModal(true)
  }

  const handleModeChange = (mode: 'cloud' | 'local_computer' | 'local_server') => {
    if (isSuperAdminAccount && mode !== 'cloud') {
      return
    }
    if (requiresApprovalForModeSwitch(storageMode, mode)) {
      openSwitchModal(mode === 'cloud' ? 'to_cloud' : 'to_local')
      return
    }
    updateSettings({
      storageSettings: {
        ...(settings.storageSettings || { serverUrl: '', folderName: '' }),
        mode,
      },
    })
    syncStorage(mode)
  }

  const handleCompleteApprovedLocalTransfer = async () => {
    if (!activeRequest || activeRequest.status !== 'approved_awaiting_local_pull') return
    setTransferBusy(true)
    setTransferError(null)
    try {
      const result = await executeApprovedSwitchToLocalPc(activeRequest.id, schoolSlug)
      updateSettings({
        storageSettings: {
          ...(settings.storageSettings || { serverUrl: '', folderName: '' }),
          mode: 'local_computer',
          folderName: result.transfer.folderName || folderName,
        },
      })
      if (institution) {
        updateInstitution({
          ...institution,
          storageMode: 'local_computer',
          folderName: result.transfer.folderName || folderName,
          storageBytes: 0,
          mediaCount: 0,
        } as any)
      }
      setFreedStorageStats({ bytes: 0, media: 0 })
      setActiveRequest(null)
      await loadStorageRequestStatus()
      setSavedNotice(
        isBn
          ? `সকল ডাটা লোকাল পিসিতে সংরক্ষিত হয়েছে এবং প্রোভাইডার ক্লাউড থেকে ${result.cleanupSummary.deletedMediaCount}টি ফাইল ও সকল ডাটা পরিষ্কার করা হয়েছে!`
          : `All data moved to Local PC and Provider Cloud freed (${result.cleanupSummary.deletedMediaCount} files & all server records cleaned)!`
      )
      setTimeout(() => setSavedNotice(null), 6000)
    } catch (err) {
      setTransferError(
        err instanceof Error
          ? err.message
          : isBn
            ? 'ডাটা স্থানান্তর সম্পন্ন করতে সমস্যা হয়েছে।'
            : 'Failed to complete Local PC transfer.'
      )
    } finally {
      setTransferBusy(false)
    }
  }

  const handleRefreshStagedSnapshot = async () => {
    if (!activeRequest || activeRequest.status !== 'pending' || activeRequest.toMode !== 'cloud') return
    setTransferBusy(true)
    setTransferError(null)
    try {
      const snap = await collectFullLocalSnapshot(schoolSlug)
      const res = await storageRequestsApi.refreshSnapshot(activeRequest.id, {
        localSummary: snap.localSummary,
        stagedSnapshot: snap.stagedSnapshot,
      })
      setActiveRequest(res.request)
      setSavedNotice(isBn ? 'লোকাল ডাটা স্ন্যাপশট আপডেট হয়েছে।' : 'Staged Local PC snapshot updated.')
      setTimeout(() => setSavedNotice(null), 3500)
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Failed to update snapshot')
    } finally {
      setTransferBusy(false)
    }
  }

  const handleCancelActiveRequest = async () => {
    if (!activeRequest || activeRequest.status !== 'pending') return
    setTransferBusy(true)
    try {
      await storageRequestsApi.cancel(activeRequest.id)
      setActiveRequest(null)
      await loadStorageRequestStatus()
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Failed to cancel request')
    } finally {
      setTransferBusy(false)
    }
  }

  const handleServerUrlChange = (url: string) => {
    updateSettings({
      storageSettings: {
        ...(settings.storageSettings || { mode: 'local_server', folderName: '' }),
        serverUrl: url,
      },
    })
    syncStorage(storageMode, url)
  }

  const handleFolderNameChange = (folder: string) => {
    updateSettings({
      storageSettings: {
        ...(settings.storageSettings || { mode: 'local_server', serverUrl: '' }),
        folderName: folder,
      },
    })
    syncStorage(storageMode, undefined, folder)
  }

  const persistTelegramToDiskIfVault = (updated: any) => {
    const vHandle = getActiveVaultHandle()
    if (vHandle) {
      void savePermanentConfigToVaultHandle(vHandle, { telegramBackup: updated }, schoolSlug)
    }
  }

  const handleBotTokenChange = (token: string) => {
    const updated = {
      ...(settings.telegramBackup || { chatId: '', autoBackup: false }),
      botToken: token,
    }
    updateSettings({ telegramBackup: updated })
    void savePermanentTelegramConfig(updated)
    persistTelegramToDiskIfVault(updated)
  }

  const handleChatIdChange = (id: string) => {
    const updated = {
      ...(settings.telegramBackup || { botToken: '', autoBackup: false }),
      chatId: id,
    }
    updateSettings({ telegramBackup: updated })
    void savePermanentTelegramConfig(updated)
    persistTelegramToDiskIfVault(updated)
  }

  const handleAutoBackupChange = (enabled: boolean) => {
    const updated = {
      ...(settings.telegramBackup || { botToken: '', chatId: '' }),
      autoBackup: enabled,
    }
    updateSettings({ telegramBackup: updated })
    void savePermanentTelegramConfig(updated)
    persistTelegramToDiskIfVault(updated)
  }

  // Backup Now action
  const handleBackupNow = async () => {
    setIsBackingUp(true)
    try {
      downloadLocalBackup(schoolSlug, schoolName)
      if (botToken && chatId) {
        await sendTelegramBackupNow({
          schoolSlug,
          schoolName,
          botToken,
          chatId,
          via: storageMode === 'local_computer' ? 'browser' : 'server',
        })
      }
      if (vault.connected) {
        await vaultSyncNow()
      }
      const nowStr = new Date().toLocaleString('en-US', {
        month: '2-digit',
        day: '2-digit',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      setLastBackupTime(nowStr)
      localStorage.setItem('edutech_last_backup_time', nowStr)
      setSavedNotice(isBn ? 'ব্যাকআপ সফলভাবে তৈরি হয়েছে!' : 'Backup successfully created!')
      setTimeout(() => setSavedNotice(null), 4000)
    } catch {
      setSavedNotice(isBn ? 'ব্যাকআপ তৈরিতে সমস্যা হয়েছে।' : 'Failed to create backup.')
      setTimeout(() => setSavedNotice(null), 4000)
    } finally {
      setIsBackingUp(false)
    }
  }

  // Change Folder action
  const handleChangeFolder = async () => {
    try {
      await vaultConnectFolder()
    } catch (err) {
      console.warn('Folder selection error:', err)
    }
  }

  // Cloud Sync action
  const handleCloudSync = async () => {
    await useClassStore.getState().syncToServer()
  }

  const displayFolderPath = vault.folderName
    ? `[DIRECTORY] /${vault.folderName}`
    : folderName
    ? `[DIRECTORY] /${folderName}`
    : '[FOLDER PATH]'

  return (
    <div className="fade-up space-y-6 w-full max-w-none pb-10">
      {/* Top Header: Kicker, Title, Subtitle, and Live Status Badge */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors mt-0.5 cursor-pointer shrink-0"
            title={isBn ? 'ফিরে যান' : 'Go back'}
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <span className="text-[0.6875rem] font-bold text-[var(--brand)] tracking-widest uppercase block mb-1">
              {isBn ? 'সেটিংস · ডেটা' : 'SETTINGS · DATA'}
            </span>
            <h2 className="text-[1.625rem] font-bold text-[var(--text-primary)] tracking-tight">
              {isBn ? 'স্টোরেজ ও ডিপ্লয়মেন্ট' : 'Storage & deployment'}
            </h2>
            <p className="text-[0.8125rem] text-[var(--text-secondary)] mt-1 max-w-xl leading-relaxed">
              {isBn
                ? 'আপনার প্রতিষ্ঠানের রেকর্ড কোথায় সংরক্ষিত হবে তা নির্ধারণ করুন। ডেটা না হারিয়ে যেকোনো সময় পরিবর্তন করতে পারবেন।'
                : "Decide where your institution's records live. You can switch modes at any time without losing data."}
            </p>
          </div>
        </div>

        {/* Live Status Pill Badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--green-light)] border border-[var(--green)]/30 text-[var(--green)] text-[0.75rem] font-semibold shrink-0 self-start md:self-auto shadow-sm">
          <span className="w-2 h-2 rounded-full bg-[var(--green)] animate-pulse" />
          <span>
            {storageMode === 'local_computer'
              ? (isBn ? 'লোকাল ডেটাবেস অনলাইন' : 'Local database online')
              : storageMode === 'cloud'
              ? (isBn ? 'ক্লাউড ডেটাবেস অনলাইন' : 'Cloud database online')
              : (isBn ? 'ভিপিএস ডেটাবেস অনলাইন' : 'VPS database online')}
          </span>
        </div>
      </div>

      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-[var(--green-light)] border border-[var(--green)]/30 text-[var(--green)] text-[0.75rem] flex items-center gap-2 shadow-sm">
          <CheckCircle2 size={16} />
          <span>{savedNotice}</span>
        </div>
      )}

      {transferError && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-500 text-[0.75rem] flex items-center gap-2">
          <XCircle size={16} className="shrink-0" />
          <span>{transferError}</span>
        </div>
      )}

      {/* Pending / Approved Storage Migration Banner */}
      {!isSuperAdminAccount && activeRequest && (
        <div
          className={`p-4 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-3.5 ${
            activeRequest.status === 'approved_awaiting_local_pull'
              ? 'bg-amber-500/10 border-amber-500/35 text-[var(--text-primary)]'
              : 'bg-[var(--bg-secondary)] border-[var(--border)] text-[var(--text-primary)]'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                activeRequest.status === 'approved_awaiting_local_pull'
                  ? 'bg-amber-500 text-white'
                  : 'bg-[var(--brand)]/12 text-[var(--brand)]'
              }`}
            >
              {activeRequest.status === 'approved_awaiting_local_pull' ? (
                <Laptop size={18} />
              ) : (
                <Clock size={18} />
              )}
            </div>
            <div className="space-y-0.5">
              <div className="text-[0.875rem] font-semibold">
                {activeRequest.status === 'approved_awaiting_local_pull'
                  ? isBn
                    ? 'সুপার অ্যাডমিন লোকাল পিসি স্টোরেজ অনুমোদন করেছেন'
                    : 'Approved: Ready to Switch to Local PC & Clean Provider Cloud'
                  : activeRequest.toMode === 'cloud'
                    ? isBn
                      ? 'প্রোভাইডার ক্লাউডে পরিবর্তনের অনুরোধ অপেক্ষমাণ'
                      : 'Pending Super Admin Approval: Local PC → Provider Cloud'
                    : isBn
                      ? 'লোকাল পিসিতে পরিবর্তনের অনুরোধ অপেক্ষমাণ'
                      : 'Pending Super Admin Approval: Provider Cloud → Local PC'}
              </div>
              <p className="text-[0.75rem] text-[var(--text-muted)] m-0">
                {activeRequest.status === 'approved_awaiting_local_pull'
                  ? isBn
                    ? 'সকল ক্লাউড ডাটা ও ফাইল আপনার পিসিতে সংরক্ষণ করুন এবং সার্ভারের স্টোরেজ ফ্রি করুন।'
                    : 'Click to download all Cloud database records & media to Local PC and free Provider Cloud.'
                  : isBn
                    ? `অনুরোধ পাঠানো হয়েছে: ${new Date(activeRequest.createdAt).toLocaleString()}`
                    : `Request submitted ${new Date(activeRequest.createdAt).toLocaleString()}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeRequest.status === 'approved_awaiting_local_pull' ? (
              <>
                {vault.supported && !vault.connected && (
                  <button
                    type="button"
                    disabled={vault.busy || transferBusy}
                    onClick={() => void vaultConnectFolder()}
                    className="h-9 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderSync size={14} />
                    {isBn ? 'আগে ফোল্ডার বাছাই করুন' : 'Choose Vault Folder First'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={handleCompleteApprovedLocalTransfer}
                  className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white border-none text-[0.75rem] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {transferBusy ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Laptop size={14} />
                  )}
                  {transferBusy
                    ? isBn
                      ? 'ডাটা স্থানান্তর হচ্ছে...'
                      : 'Transferring & Cleaning Cloud...'
                    : isBn
                      ? 'পিসিতে সেভ ও ক্লাউড পরিষ্কার করুন'
                      : 'Download to PC & Free Cloud'}
                </button>
              </>
            ) : (
              <>
                {activeRequest.toMode === 'cloud' && (
                  <button
                    type="button"
                    disabled={transferBusy}
                    onClick={handleRefreshStagedSnapshot}
                    className="h-8 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-[0.75rem] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw size={13} className={transferBusy ? 'animate-spin' : ''} />
                    {isBn ? 'স্ন্যাপশট আপডেট' : 'Refresh Snapshot'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={handleCancelActiveRequest}
                  className="h-8 px-3 rounded-lg border border-red-500/25 bg-red-500/8 text-red-600 dark:text-red-400 text-[0.75rem] font-medium cursor-pointer"
                >
                  {isBn ? 'অনুরোধ বাতিল' : 'Cancel'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {!isSuperAdminAccount && !activeRequest && latestRequest?.status === 'rejected' && (
        <div className="p-3.5 rounded-xl bg-red-500/8 border border-red-500/20 text-red-600 dark:text-red-400 text-[0.75rem] flex items-center justify-between gap-2">
          <span>
            {isBn
              ? `সর্বশেষ স্টোরেজ পরিবর্তনের অনুরোধ বাতিল হয়েছে: ${latestRequest.reviewNote || 'সুপার অ্যাডমিন কর্তৃক বাতিল'}`
              : `Last storage switch request was declined: ${latestRequest.reviewNote || 'Declined by Super Admin'}`}
          </span>
        </div>
      )}

      {/* 1. Storage Architecture Selection Cards (Provider Cloud, Local Computer, Own Server) */}
      <StorageModeSection
        isBn={isBn}
        mode={storageMode}
        isSuperAdminAccount={isSuperAdminAccount}
        activeRequest={activeRequest}
        onModeChange={handleModeChange}
        onCloudPermissionRequired={() => openSwitchModal('to_cloud')}
        onLocalPermissionRequired={() => openSwitchModal('to_local')}
      />

      {/* 2. Main Control Panel (Adapts dynamically based on active mode) */}
      {storageMode === 'local_computer' && (
        <LocalDatabaseControlPanel
          isBn={isBn}
          folderPath={displayFolderPath}
          lastBackupTime={lastBackupTime}
          isBackingUp={isBackingUp}
          providerBytes={providerBytes}
          providerMediaCount={providerMediaCount}
          onBackupNow={handleBackupNow}
          onChangeFolder={handleChangeFolder}
        />
      )}

      {storageMode === 'cloud' && (
        <ProviderCloudControlPanel
          isBn={isBn}
          lastBackupTime={lastBackupTime}
          onSyncNow={handleCloudSync}
        />
      )}

      {storageMode === 'local_server' && (
        <VPSServerControlPanel
          isBn={isBn}
          serverUrl={serverUrl}
          folderName={folderName}
          providerBytes={providerBytes}
          providerMediaCount={providerMediaCount}
          onServerUrlChange={handleServerUrlChange}
          onFolderNameChange={handleFolderNameChange}
          onSave={() => syncStorage('local_server', serverUrl, folderName)}
        />
      )}

      {/* 3. Telegram Disaster Recovery Backup (Essential when Local Computer mode is active) */}
      <TelegramBackupSection
        isBn={isBn}
        schoolSlug={schoolSlug}
        schoolName={schoolName}
        botToken={botToken}
        chatId={chatId}
        autoBackup={autoBackup}
        direct={storageMode === 'local_computer'}
        onBotTokenChange={handleBotTokenChange}
        onChatIdChange={handleChatIdChange}
        onAutoBackupChange={handleAutoBackupChange}
      />

      {/* 4. Email & Proton Mail Cloud Backup Fetcher */}
      <EmailBackupSection
        isBn={isBn}
        schoolSlug={schoolSlug}
        schoolName={schoolName}
        email={settings.backupEmail || ''}
        onEmailChange={(val) => updateSettings({ backupEmail: val })}
      />

      {/* 5. Manual JSON Backup & Restore Tools */}
      <LocalBackupSection
        isBn={isBn}
        schoolSlug={schoolSlug}
        schoolName={schoolName}
      />

      <CloudPermissionModal
        isOpen={showPermissionModal}
        onClose={() => setShowPermissionModal(false)}
        isBn={isBn}
        schoolName={schoolName}
        schoolSlug={schoolSlug}
        direction={permissionDirection}
        providerBytes={providerBytes}
        providerMediaCount={providerMediaCount}
        activeRequest={activeRequest}
        onSubmitted={(req) => {
          setActiveRequest(req)
          setLatestRequest(req)
        }}
      />
    </div>
  )
}
