import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { listarTodasOrdensServico } from '../api/client'
import Suporte from './Suporte'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  listarTodasOrdensServico: vi.fn(),
}))
vi.mock('../components/PullToRefresh', () => ({
  default: ({ aoAtualizar, children }: { aoAtualizar: () => void; children: ReactNode }) => (
    <>
      <button onClick={aoAtualizar}>puxar</button>
      {children}
    </>
  ),
}))

it('falha ao atualizar mantém a última lista e avisa', async () => {
  const listar = vi.mocked(listarTodasOrdensServico)
  listar.mockResolvedValueOnce([
    { op_pk: 1, ticket_pk: 1, task_name: 'Instalação', client_complete_name: 'ANA LIMA', op_date_sched: '2020-01-02 08:00:00' },
  ] as never)
  listar.mockRejectedValueOnce(new Error('rede'))
  render(
    <MemoryRouter>
      <Suporte />
    </MemoryRouter>,
  )
  await screen.findByText('ANA LIMA')
  fireEvent.click(screen.getByText('puxar'))
  expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível atualizar')
  expect(screen.getByText('ANA LIMA')).toBeTruthy()
})

const Onde = () => {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}

it.each([['no nome do cliente', 'ANA LIMA'], ['no título', 'Instalação'], ['na hora', '08:00']])('toque %s abre a OS', async (_, texto) => {
  vi.mocked(listarTodasOrdensServico).mockResolvedValueOnce([
    { op_pk: 2, ticket_pk: 9, task_name: 'Instalação', client_complete_name: 'ANA LIMA', op_date_sched: '2020-01-02 08:00:00' },
  ] as never)
  render(
    <MemoryRouter initialEntries={['/suporte']}>
      <Suporte />
      <Onde />
    </MemoryRouter>,
  )
  await screen.findByText('ANA LIMA')
  fireEvent.click(screen.getByText(texto, { selector: 'li *' }))
  expect(document.querySelector('output')?.textContent).toBe('/os/9?os=2')
})
