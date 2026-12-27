import React from 'react'
import { MarcaAcceso } from '@/components/ui/MarcaAcceso'
import { RecuperarForm } from './RecuperarForm'
import type { Metadata } from 'next'
import { PRODUCTO } from '@/lib/producto'

export const metadata: Metadata = {
  title: `Recuperar tu contraseña | ${PRODUCTO.nombre}`,
  description: 'Te mandamos un mail con un link para elegir una contraseña nueva.',
  robots: { index: false, follow: false },
}

export default function Pagina() {
  return (
    <div className="flex flex-col items-center w-full">
      <div className="mb-8">
        <MarcaAcceso />
      </div>
      <RecuperarForm />
    </div>
  )
}
