import { useEffect, useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';
import { api } from '../lib/api.js';

export default function DeveloperControl({ token }) {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  useEffect(() => {
    api.platformStats(token).then(setStats).catch(() => {});
    api.adminUsers(token).then(p => setUsers(p.users || [])).catch(() => {});
  }, [token]);
  const changeRole = async (id, role) => {
    await api.updateUserRole(id, role, token);
    api.adminUsers(token).then(p => setUsers(p.users || []));
  };
  return (
    <>
      <h1 className="page-title">Control room</h1>
      {stats && (
        <div className="stats-grid">
          <div className="stat"><b>{stats.users || 0}</b><span>Users</span></div>
          <div className="stat"><b>{stats.courses || 0}</b><span>Courses</span></div>
          <div className="stat"><b>{stats.subjects || 0}</b><span>Subjects</span></div>
          <div className="stat"><b>{stats.enrollments || 0}</b><span>Enrolments</span></div>
        </div>
      )}
      <section className="panel">
        <h2>User management</h2>
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Action</th></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u._id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.role}</td>
                <td>
                  <select value={u.role} onChange={e => changeRole(u._id, e.target.value)}>
                    <option value="student">student</option>
                    <option value="teacher">teacher</option>
                    <option value="developer">developer</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!users.length && <p className="muted">No users.</p>}
      </section>
    </>
  );
}
