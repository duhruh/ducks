package auth

import "github.com/duhruh/ducks/pkg/models"

type RolePermissions interface {
	LookUp(method string) (models.Role, error)
}
