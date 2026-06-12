// S4sf.Formacion — plataforma de formación + comunidad (estilo Skool), standalone.
// Extraída del módulo "/mid" de Dashboard-Ops y desacoplada como producto propio.
//
// Rutas: /mid/:clientSlug/*  (el árbol completo del infoproducto).
// La raíz "/" redirige al tenant por defecto (white-label, ver lib/midConfig.js).

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'

import MidLayout from './pages/mid/MidLayout.jsx'
import MidHome from './pages/mid/MidHome.jsx'
import MidAnuncios from './pages/mid/MidAnuncios.jsx'
import MidGrupoDetail from './pages/mid/MidGrupoDetail.jsx'
import MidLogin from './pages/mid/MidLogin.jsx'
import MidRegister from './pages/mid/MidRegister.jsx'
import MidAbout from './pages/mid/MidAbout.jsx'
import MidFormacion from './pages/mid/MidFormacion.jsx'
import MidFormacionAdmin from './pages/mid/MidFormacionAdmin.jsx'
import MidCurso from './pages/mid/MidCurso.jsx'
import MidLeccion from './pages/mid/MidLeccion.jsx'
import MidPerfil from './pages/mid/MidPerfil.jsx'
import MidCalendario from './pages/mid/MidCalendario.jsx'
import MidComunidad from './pages/mid/MidComunidad.jsx'
import MidUsers from './pages/mid/MidUsers.jsx'

import { DEFAULT_TENANT } from './lib/midConfig.js'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        {/* Raíz → tenant por defecto (white-label) */}
        <Route path="/" element={<Navigate to={`/mid/${DEFAULT_TENANT}`} replace />} />

        <Route path="/mid/:clientSlug" element={<MidLayout />}>
          <Route index element={<MidHome />} />
          <Route path="anuncios" element={<MidAnuncios />} />
          <Route path="comunidad" element={<MidComunidad />} />
          <Route path="comunidad/g/:groupId" element={<MidGrupoDetail />} />
          <Route path="grupos" element={<Navigate to=".." replace />} />
          <Route path="grupos/:groupId" element={<MidGrupoDetail />} />
          <Route path="usuarios" element={<MidUsers />} />
          <Route path="calendario" element={<MidCalendario />} />
          <Route path="login" element={<MidLogin />} />
          <Route path="register" element={<MidRegister />} />
          <Route path="about" element={<MidAbout />} />
          <Route path="perfil" element={<MidPerfil />} />
          <Route path="perfil/:userId" element={<MidPerfil />} />
          <Route path="formacion" element={<MidFormacion />} />
          <Route path="formacion/admin" element={<MidFormacionAdmin />} />
          <Route path="formacion/curso/:routeId" element={<MidCurso />} />
          <Route path="formacion/:lessonId" element={<MidLeccion />} />
        </Route>

        {/* Cualquier otra ruta → raíz */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
