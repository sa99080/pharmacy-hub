// 📍 이 파일이 놓일 위치: app/api/keep-alive/route.ts
//    (app 폴더 안에 api 폴더, 그 안에 keep-alive 폴더를 만들고 이 파일을 둡니다)
//
// 기존 pharmacy-hub 앱이 이미 쓰고 있는 Supabase 연결(app/supabase.ts)을
// 그대로 재사용합니다. 그래서 새 환경변수도, service_role 키도 필요 없습니다.
// 하는 일: 매일 pharmacy_users 테이블을 가볍게 한 번 건드려서
//          7일 방치로 인한 Supabase 자동 일시정지를 막아줍니다.
//          약국 직원 허브와 재고 앱이 같은 프로젝트라, 이거 하나로 둘 다 지켜집니다.

import { NextResponse } from 'next/server'
import { supabase } from '@/app/supabase'

export const dynamic = 'force-dynamic' // 항상 새로 실행 (캐시 안 함)

export async function GET() {
  // head:true → 실제 데이터는 안 받고 "살아있니?"만 확인하는 가장 가벼운 방식
  const { error } = await supabase
    .from('pharmacy_users')
    .select('*', { head: true, count: 'exact' })

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString() })
}