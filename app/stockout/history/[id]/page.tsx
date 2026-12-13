'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { supabase } from '../../../supabase'

type Medicine = {
  id: number
  name: string
  quantity: number
}

type MedicineLog = {
  id: number
  action: string
  delta: number | null
  previous_quantity: number | null
  new_quantity: number | null
  actor: string | null
  created_at: string
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { hour12: false })
}

export default function MedicineHistoryPage() {
  const params = useParams()
  const router = useRouter()
  const medicineId = Number(params.id)

  const [medicine, setMedicine] = useState<Medicine | null>(null)
  const [logs, setLogs] = useState<MedicineLog[]>([])
  const [loading, setLoading] = useState(true)

  async function checkAuth() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/login'); return }
    fetchData()
  }

  async function fetchData() {
    setLoading(true)
    const { data: medicineData } = await supabase
      .from('pharmacy_medicines')
      .select('id, name, quantity')
      .eq('id', medicineId)
      .maybeSingle()
    setMedicine(medicineData)

    const { data: logData } = await supabase
      .from('pharmacy_medicine_logs')
      .select('*')
      .eq('medicine_id', medicineId)
      .order('created_at', { ascending: false })
    setLogs(logData || [])
    setLoading(false)
  }

  useEffect(() => {
    checkAuth()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3">
        <button onClick={() => router.push('/stockout')} className="shrink-0 whitespace-nowrap bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-base font-bold px-5 py-3 rounded-lg shadow">
          ← 품절목록으로
        </button>
        <span className="text-gray-300">|</span>
        <h1 className="text-lg font-bold text-gray-800">{medicine ? `${medicine.name} 변동 이력` : '변동 이력'}</h1>
      </header>

      <div className="max-w-3xl mx-auto px-4 py-6">
        {loading ? (
          <div className="text-center py-12 text-gray-400">불러오는 중...</div>
        ) : logs.length === 0 ? (
          <p className="text-center text-gray-400 p-8">아직 변동 이력이 없습니다.</p>
        ) : (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-gray-600 font-semibold">일시</th>
                  <th className="text-left px-4 py-3 text-gray-600 font-semibold">액션</th>
                  <th className="text-right px-4 py-3 text-gray-600 font-semibold">변동</th>
                  <th className="text-right px-4 py-3 text-gray-600 font-semibold">결과 수량</th>
                  <th className="text-left px-4 py-3 text-gray-600 font-semibold">담당자</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, idx) => (
                  <tr key={log.id} className={idx !== logs.length - 1 ? 'border-b border-gray-100' : ''}>
                    <td className="px-4 py-3 text-gray-600">{formatDateTime(log.created_at)}</td>
                    <td className="px-4 py-3 text-gray-800 font-medium">{log.action}</td>
                    <td className="px-4 py-3 text-right text-gray-600">
                      {log.delta ? `${log.delta > 0 ? '+' : ''}${log.delta}` : '-'}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-800 font-medium">{log.new_quantity ?? '-'}개</td>
                    <td className="px-4 py-3 text-gray-600">{log.actor || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
