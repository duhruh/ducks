package db

import "gorm.io/gorm"

// DatabaseConnection - is an interface
// we use to wrap the gorm.DB
// for testing.
type DatabaseConnection interface {
	Delete(value interface{}, conds ...interface{}) (tx *gorm.DB)
	Save(value interface{}) (tx *gorm.DB)
	First(dest interface{}, conds ...interface{}) (tx *gorm.DB)
	Where(query interface{}, args ...interface{}) (tx *gorm.DB)
	Limit(limit int) (tx *gorm.DB)
}
