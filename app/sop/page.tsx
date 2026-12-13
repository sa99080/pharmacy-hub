'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '../supabase'

type MedNote = {
  id: number
  name: string
  content: string
  updated_by: string | null
  created_at: string
  updated_at: string
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { hour12: false })
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string') {
    return (err as { message: string }).message
  }
  return fallback
}

export default function SopPage() {
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<{ name: string } | null>(null)
  const [notes, setNotes] = useState<MedNote[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [actionLoading, setActionLoading] = useState(false)

  const [showAddForm, setShowAddForm] = useState(false)
  const [addName, setAddName] = useState('')
  const [addContent, setAddContent] = useState('')

  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editContent, setEditContent] = useState('')

  async function checkAuth() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/login'); return }

    const { data } = await supabase
      .from('pharmacy_users')
      .select('name')
      .eq('auth_id', user.id)
      .maybeSingle()

    setCurrentUser(data)
    fetchNotes()
  }

  async function fetchNotes() {
    setLoading(true)
    const { data } = await supabase
      .from('pharmacy_med_notes')
      .select('*')
      .order('name')
    if (data) setNotes(data)
    setLoading(false)
  }

  useEffect(() => {
    checkAuth()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const channel = supabase
      .channel('pharmacy_med_notes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pharmacy_med_notes' }, () => {
        fetchNotes()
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

  function toggleExpand(note: MedNote) {
    if (expandedId === note.id) {
      setExpandedId(null)
      setEditingId(null)
      return
    }
    setExpandedId(note.id)
    setEditingId(null)
  }

  function startEdit(note: MedNote) {
    setExpandedId(note.id)
    setEditingId(note.id)
    setEditContent(note.content)
  }

  function cancelEdit() {
    setEditingId(null)
    setEditContent('')
  }

  async function saveEdit(note: MedNote) {
    if (!editContent.trim()) {
      showMessage('error', '내용을 입력해주세요.')
      return
    }
    setActionLoading(true)
    try {
      const { error } = await supabase
        .from('pharmacy_med_notes')
        .update({ content: editContent.trim(), updated_by: actorName() })
        .eq('id', note.id)
      if (error) throw error
      showMessage('success', `${note.name} 내용을 수정했습니다.`)
      setEditingId(null)
      fetchNotes()
    } catch (err) {
      showMessage('error', errorMessage(err, '수정 중 오류가 발생했습니다.'))
    }
    setActionLoading(false)
  }

  async function handleAddSubmit() {
    const name = addName.trim()
    const content = addContent.trim()
    if (!name || !content) {
      showMessage('error', '약 이름과 내용을 모두 입력해주세요.')
      return
    }

    setActionLoading(true)
    try {
      const { data: existing } = await supabase
        .from('pharmacy_med_notes')
        .select('*')
        .ilike('name', name)
        .maybeSingle()

      if (existing) {
        showMessage('error', `이미 등록된 약입니다. 아래 "${existing.name}" 항목에서 수정해주세요.`)
        setShowAddForm(false)
        setAddName('')
        setAddContent('')
        setExpandedId(existing.id)
        setEditingId(existing.id)
        setEditContent(existing.content)
        return
      }

      const { error } = await supabase
        .from('pharmacy_med_notes')
        .insert({ name, content, updated_by: actorName() })
      if (error) throw error

      showMessage('success', `${name} 등록 완료`)
      setShowAddForm(false)
      setAddName('')
      setAddContent('')
      fetchNotes()
    } catch (err) {
      showMessage('error', errorMessage(err, '등록 중 오류가 발생했습니다.'))
    }
    setActionLoading(false)
  }

  const keyword = search.trim()
  const filtered = notes.filter(n => n.name.includes(keyword) || n.content.includes(keyword))

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/')} className="shrink-0 whitespace-nowrap bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-base font-bold px-5 py-3 rounded-lg shadow">
            ← 메인으로
          </button>
          <span className="text-gray-300">|</span>
          <h1 className="text-lg font-bold text-gray-800">📋 약품 SOP</h1>
        </div>
        {currentUser && <span className="text-sm text-gray-500">{currentUser.name}님</span>}
      </header>

      <div className="max-w-3xl mx-auto px-4 py-6">
        {message && (
          <div className={`mb-4 px-4 py-3 rounded-lg text-sm font-medium ${
            message.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
          }`}>
            {message.text}
          </div>
        )}

        <div className="flex gap-2 mb-4">
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="약 이름 또는 내용 검색"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          <button
            onClick={() => setShowAddForm(v => !v)}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg whitespace-nowrap"
          >
            + 새 항목 추가
          </button>
        </div>

        {showAddForm && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-4 flex flex-col gap-2">
            <input
              value={addName}
              onChange={e => setAddName(e.target.value)}
              placeholder="약 이름"
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <textarea
              value={addContent}
              onChange={e => setAddContent(e.target.value)}
              placeholder="예) 용법: / 보관: / 주의사항: 등 자유롭게 적어주세요"
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm min-h-24 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <button
              onClick={handleAddSubmit}
              disabled={actionLoading}
              className="self-end bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50"
            >
              저장
            </button>
          </div>
        )}

        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          {loading ? (
            <div className="text-center py-12 text-gray-400">불러오는 중...</div>
          ) : filtered.length === 0 ? (
            <p className="text-center text-gray-400 p-8">등록된 항목이 없습니다.</p>
          ) : (
            filtered.map((note, idx) => {
              const isExpanded = expandedId === note.id
              const isEditing = editingId === note.id
              return (
                <div key={note.id} className={`p-4 ${idx !== filtered.length - 1 ? 'border-b border-gray-100' : ''}`}>
                  <button onClick={() => toggleExpand(note)} className="w-full flex items-center justify-between text-left">
                    <div>
                      <p className="font-medium text-gray-800">{note.name}</p>
                      <p className="text-xs text-gray-400 mt-0.5">수정: {note.updated_by || '-'} · {formatDateTime(note.updated_at)}</p>
                    </div>
                    <span className="text-gray-400">{isExpanded ? '▴' : '▾'}</span>
                  </button>

                  {isExpanded && (
                    isEditing ? (
                      <div className="mt-3 flex flex-col gap-2">
                        <textarea
                          value={editContent}
                          onChange={e => setEditContent(e.target.value)}
                          className="border border-gray-300 rounded-lg px-3 py-2 text-sm min-h-24 focus:outline-none focus:ring-2 focus:ring-blue-400"
                          autoFocus
                        />
                        <div className="flex gap-2 self-end">
                          <button onClick={cancelEdit} className="border border-gray-300 text-gray-700 text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-gray-50">취소</button>
                          <button onClick={() => saveEdit(note)} disabled={actionLoading} className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-3 py-1.5 rounded-lg disabled:opacity-50">저장</button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3">
                        <p className="bg-gray-50 rounded-lg p-3 text-sm text-gray-600 whitespace-pre-line">{note.content}</p>
                        <button onClick={() => startEdit(note)} className="mt-2 text-xs font-medium text-blue-600 hover:underline">✏️ 수정</button>
                      </div>
                    )
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
