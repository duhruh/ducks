package auth

import "github.com/duhruh/ducks/backend/pkg/models"

type RolePermissions interface {
	LookUp(method string) (models.Role, error)
}
