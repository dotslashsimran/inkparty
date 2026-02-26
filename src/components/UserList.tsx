
import { useRoomStore } from '../stores';

export function UserList() {
  const users = useRoomStore((s) => s.users);

  return (
    <div className="user-list">
      <h3>Connected ({users.length})</h3>
      <ul>
        {users.map((user) => (
          <li key={user.id} className="user-item">
            <span
              className="user-dot"
              style={{ backgroundColor: user.color }}
            />
            <span className="user-name">{user.displayName}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
