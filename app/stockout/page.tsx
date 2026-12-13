'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../supabase'

type Medicine = {
  id: number
  name: string
  quantity: number
  active: boolean
  last_checked_at: string
  memo: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

type MedicineLog = {
  id: number
  medicine_id: number
  action: string
  delta: number | null
  previous_quantity: number | null
  new_quantity: number | null
  actor: string | null
  created_at: string
}

const STALE_MS = 30 * 24 * 60 * 60 * 1000

function isStale(m: Medicine) {
  return Date.now() - new Date(m.last_checked_at).getTime() > STALE_MS
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { hour12: false })
}

// Supabase 에러는 Error 인스턴스가 아니라 { message, code, details } 형태의 일반 객체로 온다.
function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string') {
    return (err as { message: string }).message
  }
  return fallback
}

export default function StockoutPage() {
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<{ name: string } | null>(null)
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [actionLoading, setActionLoading] = useState(false)

  const [showRegisterForm, setShowRegisterForm] = useState(false)
  const [registerName, setRegisterName] = useState('')
  const [registerQty, setRegisterQty] = useState('')
  const [duplicateTarget, setDuplicateTarget] = useState<{ medicine: Medicine; qty: number } | null>(null)

  const [adjusting, setAdjusting] = useState<{ id: number; type: '입고' | '사용' } | null>(null)
  const [adjustValue, setAdjustValue] = useState('')
  const [adjustError, setAdjustError] = useState('')

  const [historyOpenId, setHistoryOpenId] = useState<number | null>(null)
  const [historyLogs, setHistoryLogs] = useState<Record<number, MedicineLog[]>>({})

  const [sortMode, setSortMode] = useState<'name' | 'stale'>('name')

  const [memoEditingId, setMemoEditingId] = useState<number | null>(null)
  const [memoValue, setMemoValue] = useState('')

  const [deleteTarget, setDeleteTarget] = useState<Medicine | null>(null)
  const [deleteOrigin, setDeleteOrigin] = useState<'manual' | 'reminder'>('manual')

  async function checkAuth() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/login'); return }

    const { data } = await supabase
      .from('pharmacy_users')
      .select('name')
      .eq('auth_id', user.id)
      .maybeSingle()

    setCurrentUser(data)
    fetchMedicines()
  }

  async function fetchMedicines() {
    setLoading(true)
    const { data } = await supabase
      .from('pharmacy_medicines')
      .select('*')
      .eq('active', true)
      .order('name')
    if (data) setMedicines(data)
    setLoading(false)
  }

  useEffect(() => {
    checkAuth()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const channel = supabase
      .channel('pharmacy_medicines_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pharmacy_medicines' }, () => {
        fetchMedicines()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  function showMessage(type: 'success' | 'error', text: string) {
    setMessage({ type, text })
    setTimeout(() => setMessage(null), 3000)
  }

  function actorName() {
    return currentUser?.name || '알수없음'
  }

  async function insertLog(
    medicineId: number,
    action: MedicineLog['action'],
    delta: number | null,
    previousQuantity: number | null,
    newQuantity: number | null
  ) {
    await supabase.from('pharmacy_medicine_logs').insert({
      medicine_id: medicineId,
      action,
      delta,
      previous_quantity: previousQuantity,
      new_quantity: newQuantity,
      actor: actorName(),
    })
  }

  // ---- 새 약 등록 ----
  async function handleRegisterSubmit() {
    const name = registerName.trim()
    const qty = Number(registerQty)
    if (!name || !Number.isInteger(qty) || qty < 0) {
      showMessage('error', '약 이름과 현재 재고 수량을 정확히 입력해주세요.')
      return
    }

    setActionLoading(true)
    try {
      const { data: existing } = await supabase
        .from('pharmacy_medicines')
        .select('*')
        .ilike('name', name)
        .maybeSingle()

      if (existing?.active) {
        setDuplicateTarget({ medicine: existing, qty })
        setShowRegisterForm(false)
        setRegisterName('')
        setRegisterQty('')
        return
      }

      if (existing && !existing.active) {
        const { data: updated, error } = await supabase
          .from('pharmacy_medicines')
          .update({ active: true, quantity: qty, updated_by: actorName(), last_checked_at: new Date().toISOString() })
          .eq('id', existing.id)
          .select()
          .single()
        if (error) throw error
        await insertLog(existing.id, '등록', qty, 0, qty)
        showMessage('success', `${updated.name} 재등록 완료 — 현재 재고 ${qty}개`)
      } else {
        const { data: created, error } = await supabase
          .from('pharmacy_medicines')
          .insert({ name, quantity: qty, updated_by: actorName() })
          .select()
          .single()
        if (error) throw error
        await insertLog(created.id, '등록', qty, 0, qty)
        showMessage('success', `${created.name} 등록 완료 — 현재 재고 ${qty}개`)
      }

      setShowRegisterForm(false)
      setRegisterName('')
      setRegisterQty('')
      fetchMedicines()
    } catch (err) {
      showMessage('error', errorMessage(err, '등록 중 오류가 발생했습니다.'))
    }
    setActionLoading(false)
  }

  async function handleDuplicateConfirm() {
    if (!duplicateTarget) return
    setActionLoading(true)
    try {
      await applySetQuantity(duplicateTarget.medicine, duplicateTarget.qty)
    } finally {
      setDuplicateTarget(null)
      setActionLoading(false)
    }
  }

  // ---- 입고/사용 ----
  async function applySetQuantity(medicine: Medicine, newQuantity: number) {
    const previous = medicine.quantity
    const { error } = await supabase
      .from('pharmacy_medicines')
      .update({ quantity: newQuantity, updated_by: actorName(), last_checked_at: new Date().toISOString() })
      .eq('id', medicine.id)
    if (error) { showMessage('error', error.message); return }
    await insertLog(medicine.id, '수량설정', newQuantity - previous, previous, newQuantity)
    showMessage('success', `${medicine.name} 재고를 ${newQuantity}개로 재설정했습니다. (이전 ${previous}개 → 변경 ${newQuantity}개)`)
    fetchMedicines()
  }

  function openAdjust(medicine: Medicine, type: '입고' | '사용') {
    setAdjusting({ id: medicine.id, type })
    setAdjustValue('')
    setAdjustError('')
  }

  function closeAdjust() {
    setAdjusting(null)
    setAdjustValue('')
    setAdjustError('')
  }

  async function confirmAdjust(medicine: Medicine) {
    if (!adjusting) return
    const amount = Number(adjustValue)
    if (!Number.isInteger(amount) || amount <= 0) {
      setAdjustError('숫자만 입력해주세요.')
      return
    }
    if (adjusting.type === '사용' && amount > medicine.quantity) {
      setAdjustError(`현재 재고(${medicine.quantity}개)보다 많습니다. 다시 확인해주세요.`)
      return
    }

    const newQuantity = adjusting.type === '입고' ? medicine.quantity + amount : medicine.quantity - amount
    setActionLoading(true)
    try {
      const { error } = await supabase
        .from('pharmacy_medicines')
        .update({ quantity: newQuantity, updated_by: actorName(), last_checked_at: new Date().toISOString() })
        .eq('id', medicine.id)
      if (error) throw error
      await insertLog(
        medicine.id,
        adjusting.type,
        adjusting.type === '입고' ? amount : -amount,
        medicine.quantity,
        newQuantity
      )
      showMessage('success', `반영 완료 — ${medicine.name} 현재 재고 ${newQuantity}개`)
      closeAdjust()
      fetchMedicines()
    } catch (err) {
      setAdjustError(errorMessage(err, '처리 중 오류가 발생했습니다.'))
    }
    setActionLoading(false)
  }

  // ---- 이력 ----
  async function toggleHistory(medicine: Medicine) {
    if (historyOpenId === medicine.id) {
      setHistoryOpenId(null)
      return
    }
    const { data } = await supabase
      .from('pharmacy_medicine_logs')
      .select('*')
      .eq('medicine_id', medicine.id)
      .order('created_at', { ascending: false })
      .limit(5)
    setHistoryLogs(prev => ({ ...prev, [medicine.id]: data || [] }))
    setHistoryOpenId(medicine.id)
  }

  // ---- 메모 ----
  function openMemoEdit(medicine: Medicine) {
    setMemoEditingId(medicine.id)
    setMemoValue(medicine.memo || '')
  }

  function closeMemoEdit() {
    setMemoEditingId(null)
    setMemoValue('')
  }

  async function saveMemo(medicine: Medicine) {
    setActionLoading(true)
    try {
      await supabase
        .from('pharmacy_medicines')
        .update({ memo: memoValue.trim() || null })
        .eq('id', medicine.id)
      closeMemoEdit()
      fetchMedicines()
    } finally {
      setActionLoading(false)
    }
  }

  // ---- 30일 미확인 ----
  async function markStillOutOfStock(medicine: Medicine) {
    setActionLoading(true)
    try {
      await supabase
        .from('pharmacy_medicines')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('id', medicine.id)
      await insertLog(medicine.id, '확인', 0, medicine.quantity, medicine.quantity)
      showMessage('success', `확인 처리되었습니다. (${medicine.name}, 계속 품절 상태 유지)`)
      fetchMedicines()
    } finally {
      setActionLoading(false)
    }
  }

  function openDelete(medicine: Medicine, origin: 'manual' | 'reminder') {
    setDeleteTarget(medicine)
    setDeleteOrigin(origin)
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    setActionLoading(true)
    try {
      await supabase.from('pharmacy_medicines').update({ active: false }).eq('id', deleteTarget.id)
      await insertLog(deleteTarget.id, '삭제', null, deleteTarget.quantity, deleteTarget.quantity)
      showMessage('success', `${deleteTarget.name}을 삭제했습니다.`)
      setDeleteTarget(null)
      fetchMedicines()
    } finally {
      setActionLoading(false)
    }
  }

  async function handleDeleteCancel() {
    if (!deleteTarget) return
    if (deleteOrigin === 'reminder') {
      await supabase
        .from('pharmacy_medicines')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('id', deleteTarget.id)
      await insertLog(deleteTarget.id, '확인', 0, deleteTarget.quantity, deleteTarget.quantity)
      showMessage('success', '삭제를 취소했습니다. 계속 품절 상태로 유지됩니다.')
      fetchMedicines()
    }
    setDeleteTarget(null)
  }

  const filtered = medicines
    .filter(m => m.name.includes(search.trim()))
    .sort((a, b) => {
      if (sortMode === 'stale') {
        return new Date(a.last_checked_at).getTime() - new Date(b.last_checked_at).getTime()
      }
      return a.name.localeCompare(b.name, 'ko')
    })
  const staleCount = medicines.filter(isStale).length

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/')} className="shrink-0 whitespace-nowrap bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-base font-bold px-5 py-3 rounded-lg shadow">
            ← 메인으로
          </button>
          <span className="text-gray-300">|</span>
          <h1 className="text-lg font-bold text-gray-800">💊 품절약 재고관리</h1>
        </div>
        {currentUser && <span className="text-sm text-gray-500">{currentUser.name}님</span>}
      </header>

      <div className="max-w-5xl mx-auto px-4 py-6">
        {message && (
          <div className={`mb-4 px-4 py-3 rounded-lg text-sm font-medium ${
            message.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
          }`}>
            {message.text}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
            <p className="text-sm text-gray-500">품절 약</p>
            <p className="text-2xl font-bold text-gray-800">{medicines.length}</p>
          </div>
          <div className="bg-orange-50 rounded-lg border border-orange-200 p-4">
            <p className="text-sm text-orange-600">30일 이상 미확인</p>
            <p className="text-2xl font-bold text-orange-600">{staleCount}</p>
          </div>
        </div>

        <div className="flex gap-2 mb-4">
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="약 이름 검색"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          <button
            onClick={() => setShowRegisterForm(v => !v)}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg whitespace-nowrap"
          >
            + 새 약 등록
          </button>
        </div>

        {showRegisterForm && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-4 flex flex-wrap gap-2 items-center">
            <input
              value={registerName}
              onChange={e => setRegisterName(e.target.value)}
              placeholder="약 이름 (예: 우루사)"
              className="flex-[3] min-w-[160px] border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <input
              type="number"
              value={registerQty}
              onChange={e => setRegisterQty(e.target.value)}
              placeholder="현재 재고"
              className="flex-1 min-w-[80px] border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <button
              onClick={handleRegisterSubmit}
              disabled={actionLoading}
              className="w-40 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50"
            >
              저장
            </button>
          </div>
        )}

        <div className="flex justify-end items-center gap-2 mb-2">
          <span className="text-xs text-gray-500">정렬</span>
          <button
            onClick={() => setSortMode('name')}
            className={`text-xs font-medium px-3 py-1 rounded-full ${
              sortMode === 'name' ? 'bg-blue-600 text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            이름순
          </button>
          <button
            onClick={() => setSortMode('stale')}
            className={`text-xs font-medium px-3 py-1 rounded-full ${
              sortMode === 'stale' ? 'bg-blue-600 text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            오래된 순
          </button>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          {loading ? (
            <div className="text-center py-12 text-gray-400">불러오는 중...</div>
          ) : filtered.length === 0 ? (
            <p className="text-center text-gray-400 p-8">등록된 품절약이 없습니다.</p>
          ) : (
            filtered.map((m, idx) => {
              const stale = isStale(m)
              const badgeClass = m.quantity === 0
                ? 'bg-red-100 text-red-700'
                : stale
                ? 'bg-orange-100 text-orange-700'
                : 'bg-green-100 text-green-700'
              const badgeText = m.quantity === 0 ? '재고 소진' : `${m.quantity}개`

              return (
                <div key={m.id} className={`p-4 ${idx !== filtered.length - 1 ? 'border-b border-gray-100' : ''}`}>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <p className="font-medium text-gray-800">{m.name}</p>
                      {stale ? (
                        <p className="text-xs text-orange-500 mt-0.5">
                          ⚠ 30일 이상 미확인 · {new Date(m.last_checked_at).toLocaleDateString('ko-KR')}부터
                        </p>
                      ) : (
                        <p className="text-xs text-gray-400 mt-0.5">수정: {m.updated_by || '-'} · {formatDateTime(m.updated_at)}</p>
                      )}

                      {memoEditingId === m.id ? (
                        <div className="flex items-center gap-2 mt-1.5">
                          <input
                            value={memoValue}
                            onChange={e => setMemoValue(e.target.value)}
                            placeholder="__일 __요일 몇박스 입고예정"
                            className="text-xs border border-gray-300 rounded-lg px-2 py-1 w-64 focus:outline-none focus:ring-2 focus:ring-blue-400"
                            autoFocus
                          />
                          <button onClick={() => saveMemo(m)} disabled={actionLoading} className="text-xs font-medium text-blue-600 hover:underline disabled:opacity-50">저장</button>
                          <button onClick={closeMemoEdit} className="text-xs font-medium text-gray-400 hover:underline">취소</button>
                        </div>
                      ) : m.memo ? (
                        <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                          📝 {m.memo}
                          <button onClick={() => openMemoEdit(m)} aria-label="메모 수정" className="text-gray-400 hover:text-gray-600">✏️</button>
                        </p>
                      ) : (
                        <button onClick={() => openMemoEdit(m)} className="text-xs text-blue-500 hover:underline mt-1">+ 메모 추가</button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-medium px-2 py-1 rounded-full ${badgeClass}`}>{badgeText}</span>
                      {stale ? (
                        <>
                          <button onClick={() => markStillOutOfStock(m)} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-orange-300 text-orange-600 hover:bg-orange-50">아직 품절</button>
                          <button onClick={() => openDelete(m, 'reminder')} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-red-300 text-red-600 hover:bg-red-50">품절풀림</button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => openAdjust(m, '입고')} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">입고</button>
                          <button onClick={() => openAdjust(m, '사용')} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">사용</button>
                        </>
                      )}
                      <button onClick={() => toggleHistory(m)} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">이력</button>
                      <button onClick={() => openDelete(m, 'manual')} className="text-xs font-medium px-3 py-1.5 rounded-lg border border-red-300 text-red-500 hover:bg-red-50">삭제</button>
                    </div>
                  </div>

                  {adjusting?.id === m.id && (
                    <div className="mt-3 bg-gray-50 rounded-lg p-3 flex items-center gap-2 flex-wrap">
                      <span className="text-sm text-gray-600">{adjusting.type}</span>
                      <input
                        type="number"
                        value={adjustValue}
                        onChange={e => setAdjustValue(e.target.value)}
                        className="w-24 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                        autoFocus
                      />
                      <button onClick={() => confirmAdjust(m)} disabled={actionLoading} className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-3 py-1.5 rounded-lg disabled:opacity-50">확인</button>
                      <button onClick={closeAdjust} className="border border-gray-300 text-gray-700 text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-gray-100">취소</button>
                      {adjustError && <span className="text-xs text-red-500 w-full">{adjustError}</span>}
                    </div>
                  )}

                  {historyOpenId === m.id && (
                    <div className="mt-3 bg-gray-50 rounded-lg p-3">
                      {(historyLogs[m.id] || []).length === 0 ? (
                        <p className="text-xs text-gray-400">아직 변동 이력이 없습니다.</p>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {(historyLogs[m.id] || []).map(log => (
                            <div key={log.id} className="flex justify-between text-xs text-gray-600">
                              <span>
                                {formatDateTime(log.created_at)} · {log.action}
                                {log.delta ? ` ${log.delta > 0 ? '+' : ''}${log.delta}` : ''} → {log.new_quantity}개
                              </span>
                              <span className="text-gray-400">{log.actor || '-'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <button
                        onClick={() => router.push(`/stockout/history/${m.id}`)}
                        className="mt-2 w-full text-xs font-medium text-blue-600 hover:underline text-center"
                      >
                        더보기
                      </button>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* 중복 등록 확인 모달 */}
      {duplicateTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <h3 className="text-lg font-bold text-gray-800 mb-2">이미 등록된 약</h3>
            <p className="text-sm text-gray-600 mb-6">
              이미 등록되어 있는 약입니다 (현재 재고 {duplicateTarget.medicine.quantity}개). 수량을 조절하시겠습니까?
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDuplicateTarget(null)} disabled={actionLoading}
                className="flex-1 border border-gray-300 text-gray-700 text-sm font-medium py-2 rounded-lg hover:bg-gray-50">
                조회완료
              </button>
              <button onClick={handleDuplicateConfirm} disabled={actionLoading}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2 rounded-lg disabled:opacity-50">
                수정
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 삭제 확인 모달 */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <h3 className="text-lg font-bold text-gray-800 mb-2">약 삭제</h3>
            <p className="text-sm text-gray-600 mb-6">
              <span className="font-semibold text-red-600">{deleteTarget.name}</span> (현재 재고 {deleteTarget.quantity}개)을 삭제하시겠습니까?
            </p>
            <div className="flex gap-3">
              <button onClick={handleDeleteCancel} disabled={actionLoading}
                className="flex-1 border border-gray-300 text-gray-700 text-sm font-medium py-2 rounded-lg hover:bg-gray-50">
                취소
              </button>
              <button onClick={handleDeleteConfirm} disabled={actionLoading}
                className="flex-1 bg-red-500 hover:bg-red-600 text-white text-sm font-medium py-2 rounded-lg disabled:opacity-50">
                삭제
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
